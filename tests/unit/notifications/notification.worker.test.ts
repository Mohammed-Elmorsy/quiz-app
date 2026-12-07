import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../../src/db/connection.js';
import { createNotificationsRepository } from '../../../src/modules/notifications/notifications.repository.js';
import {
  createNotificationWorker,
  type NotificationWorker,
} from '../../../src/modules/notifications/notification.worker.js';
import { PERFORMANCE_MESSAGES } from '../../../src/modules/attempts/performance.js';
import { silentLogger } from '../../../src/shared/logger.js';
import { FakeEmailService, fakeClock } from '../../helpers/fakes.js';
import {
  answerKey,
  createQuiz,
  createTestApp,
  createUser,
  startAttempt,
  submitWithScore,
  type TestApi,
} from '../../helpers/test-app.js';

interface NotificationRow {
  id: string;
  attempt_id: string;
  status: string;
  retry_count: number;
  last_error: string | null;
  payload: string;
  next_attempt_at: string;
  sent_at: string | null;
}

let db: Db;
let api: TestApi;
let time: ReturnType<typeof fakeClock>;
let email: FakeEmailService;
let worker: NotificationWorker;

const rows = (): NotificationRow[] =>
  db.prepare('SELECT * FROM notifications ORDER BY rowid').all() as NotificationRow[];

const only = (): NotificationRow => {
  const all = rows();
  expect(all).toHaveLength(1);
  return all[0] as NotificationRow;
};

/** Creates a user + quiz and submits an attempt scoring 3/5; returns its attempt id. */
async function submitAttempt(name = 'Ada Lovelace', emailAddress = 'ada@example.com') {
  const user = await createUser(api, { name, email: emailAddress });
  const quiz = await createQuiz(api);
  const { attemptId } = await startAttempt(api, user.id, quiz.id);
  await submitWithScore(api, attemptId, quiz, 3);
  return attemptId;
}

beforeEach(() => {
  time = fakeClock();
  ({ db, api } = createTestApp({ clock: time.clock }));
  email = new FakeEmailService();
  worker = createNotificationWorker({
    repository: createNotificationsRepository(db),
    emailService: email,
    clock: time.clock,
    logger: silentLogger,
    sendTimeoutMs: 50,
  });
});

afterEach(async () => {
  await worker.stop();
});

describe('on submission (outbox)', () => {
  it('stores exactly one pending notification with a full results snapshot', async () => {
    const attemptId = await submitAttempt();
    const row = only();

    expect(row).toMatchObject({
      attempt_id: attemptId,
      status: 'pending',
      retry_count: 0,
      last_error: null,
      sent_at: null,
      next_attempt_at: time.iso(),
    });
    expect(JSON.parse(row.payload)).toEqual({
      userName: 'Ada Lovelace',
      userEmail: 'ada@example.com',
      quizTitle: 'LLM Fundamentals',
      correct: 3,
      total: 5,
      percent: 60,
      performanceMessage: PERFORMANCE_MESSAGES.fair,
      completedAt: time.iso(),
    });
  });

  it('stores no notification when the submission is rejected', async () => {
    const user = await createUser(api);
    const quiz = await createQuiz(api);
    const { attemptId } = await startAttempt(api, user.id, quiz.id);
    const [first, second] = answerKey(quiz);

    await api()
      .post(`/attempts/${attemptId}/submit`)
      .send({ answers: [{ questionId: first?.questionId, optionId: second?.correctOptionId }] })
      .expect(400);
    expect(rows()).toHaveLength(0);
  });

  it('wakes the notifier after a successful submission', async () => {
    const wake = vi.fn();
    ({ db, api } = createTestApp({ clock: time.clock, notifier: { wake } }));
    await submitAttempt();
    expect(wake).toHaveBeenCalledOnce();
  });

  it('still succeeds when waking the notifier throws', async () => {
    ({ db, api } = createTestApp({
      clock: time.clock,
      notifier: {
        wake: () => {
          throw new Error('worker down');
        },
      },
    }));
    await submitAttempt(); // submitWithScore expects 200
    expect(only().status).toBe('pending');
  });
});

describe('worker.runOnce', () => {
  it('sends a due notification with the summary and marks it sent', async () => {
    await submitAttempt();
    await worker.runOnce();

    const row = only();
    expect(row).toMatchObject({ status: 'sent', sent_at: time.iso(), last_error: null });
    expect(email.sent).toHaveLength(1);

    const message = email.sent[0];
    expect(message?.to).toBe('ada@example.com');
    expect(message?.idempotencyKey).toBe(row.id);
    for (const fragment of [
      'Ada Lovelace',
      'ada@example.com',
      'LLM Fundamentals',
      '3/5',
      '60%',
      PERFORMANCE_MESSAGES.fair,
      time.iso(),
    ]) {
      expect(`${message?.subject ?? ''}\n${message?.text ?? ''}`).toContain(fragment);
    }
  });

  it('never sends the same notification twice', async () => {
    await submitAttempt();
    await worker.runOnce();
    time.advance(60_000);
    await worker.runOnce();
    expect(email.calls).toBe(1);
  });

  it('on failure keeps it pending, records the error and schedules a retry after the backoff', async () => {
    email.setBehavior(() => new Error('SMTP unavailable'));
    await submitAttempt();
    await worker.runOnce();

    expect(only()).toMatchObject({
      status: 'pending',
      retry_count: 1,
      last_error: expect.stringContaining('SMTP unavailable'),
      next_attempt_at: new Date(time.clock.now().getTime() + 2_000).toISOString(),
    });

    // Not due yet: no send.
    time.advance(1_999);
    await worker.runOnce();
    expect(email.calls).toBe(1);

    // Due: retried, and this time it succeeds.
    email.setBehavior(() => undefined);
    time.advance(1);
    await worker.runOnce();
    expect(email.calls).toBe(2);
    expect(only().status).toBe('sent');
  });

  it('marks it failed after the initial send plus 3 retries all fail, and stops trying', async () => {
    email.setBehavior(() => new Error('SMTP unavailable'));
    await submitAttempt();

    await worker.runOnce(); // initial send
    for (const delay of [2_000, 4_000, 8_000]) {
      time.advance(delay);
      await worker.runOnce(); // retries 1..3
    }

    expect(email.calls).toBe(4);
    expect(only()).toMatchObject({
      status: 'failed',
      retry_count: 3,
      last_error: expect.stringContaining('SMTP unavailable'),
      sent_at: null,
    });

    time.advance(3_600_000);
    await worker.runOnce();
    expect(email.calls).toBe(4);
  });

  it('treats a send that exceeds the timeout as a failure', async () => {
    email.setBehavior(() => 'hang');
    await submitAttempt();
    await worker.runOnce();

    expect(only()).toMatchObject({
      status: 'pending',
      retry_count: 1,
      last_error: expect.stringMatching(/timed out/i),
    });
  });

  it('isolates failures: one failing notification does not block the others', async () => {
    await submitAttempt('Ada', 'ada@example.com');
    await submitAttempt('Grace', 'grace@example.com');
    email.setBehavior((msg) => (msg.to === 'ada@example.com' ? new Error('bounced') : undefined));

    await worker.runOnce();

    const [ada, grace] = rows();
    expect(ada?.status).toBe('pending');
    expect(ada?.retry_count).toBe(1);
    expect(grace?.status).toBe('sent');
  });
});

describe('worker loop', () => {
  it('start() delivers pending notifications in the background and stop() halts it', async () => {
    await submitAttempt();
    worker.start();

    await vi.waitFor(() => {
      expect(only().status).toBe('sent');
    });
    await worker.stop();
    expect(email.calls).toBe(1);
  });
});
