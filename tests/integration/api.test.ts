import { beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN_AUTH,
  answerKey,
  createQuiz,
  createTestApp,
  createUser,
  expectNoAnswerKey,
  quizInput,
  startAttempt,
  submitWithScore,
  type PublicQuiz,
  type TestApi,
} from '../helpers/test-app.js';
import { PERFORMANCE_MESSAGES } from '../../src/modules/attempts/performance.js';

let api: TestApi;
let userId: string;
let quiz: PublicQuiz;

beforeEach(async () => {
  ({ api } = createTestApp());
  userId = (await createUser(api)).id;
  quiz = await createQuiz(api);
});

describe('answer key never leaks before submission', () => {
  it('quiz list and quiz detail expose no correctness or explanations', async () => {
    const detail = await api().get(`/quizzes/${quiz.id}`).expect(200);
    expect(detail.body.questions).toHaveLength(5);
    expectNoAnswerKey(detail.body);

    const list = await api().get('/quizzes').expect(200);
    expect(list.body[0]).toMatchObject({ id: quiz.id, questionCount: 5 });
    expectNoAnswerKey(list.body);
  });

  it('starting an attempt and reading it before submission expose no answer key', async () => {
    const started = await api().post('/attempts').send({ userId, quizId: quiz.id }).expect(201);
    expectNoAnswerKey(started.body);

    const inProgress = await api().get(`/attempts/${started.body.attemptId}`).expect(200);
    expect(inProgress.body.status).toBe('in_progress');
    expect(inProgress.body).not.toHaveProperty('results');
    expectNoAnswerKey(inProgress.body);
  });
});

describe('submission', () => {
  it('returns score, performance message and breakdown with answers revealed', async () => {
    const { attemptId } = await startAttempt(api, userId, quiz.id);
    const res = await submitWithScore(api, attemptId, quiz, 3);
    const key = answerKey(quiz);

    expect(res.body).toMatchObject({
      attemptId,
      status: 'completed',
      score: { correct: 3, total: 5, percent: 60 },
      performanceMessage: PERFORMANCE_MESSAGES.fair,
    });
    expect(res.body.results[0]).toEqual({
      questionId: key[0]?.questionId,
      questionText: 'Question 1?',
      selectedOptionId: key[0]?.correctOptionId,
      correctOptionId: key[0]?.correctOptionId,
      isCorrect: true,
      explanation: 'Explanation 1.',
    });

    const stored = await api().get(`/attempts/${attemptId}`).expect(200);
    expect(stored.body).toEqual(res.body);
  });

  it('rejects a question from another quiz with 400 and saves nothing', async () => {
    const other = answerKey(await createQuiz(api, quizInput(2, 'Other')))[0];
    const { attemptId } = await startAttempt(api, userId, quiz.id);

    const res = await api()
      .post(`/attempts/${attemptId}/submit`)
      .send({ answers: [{ questionId: other?.questionId, optionId: other?.correctOptionId }] })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    const after = await api().get(`/attempts/${attemptId}`).expect(200);
    expect(after.body.status).toBe('in_progress');
  });

  it('rejects a second submission with 409 and keeps the first result', async () => {
    const { attemptId } = await startAttempt(api, userId, quiz.id);
    await submitWithScore(api, attemptId, quiz, 2);

    const res = await api().post(`/attempts/${attemptId}/submit`).send({ answers: [] }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');

    const after = await api().get(`/attempts/${attemptId}`).expect(200);
    expect(after.body.score.correct).toBe(2);
  });

  it('a retake creates a new attempt and leaves the earlier one unchanged', async () => {
    const first = await startAttempt(api, userId, quiz.id);
    await submitWithScore(api, first.attemptId, quiz, 5);
    const second = await startAttempt(api, userId, quiz.id);
    await submitWithScore(api, second.attemptId, quiz, 1);

    const firstAfter = await api().get(`/attempts/${first.attemptId}`).expect(200);
    expect(second.attemptId).not.toBe(first.attemptId);
    expect(firstAfter.body.score).toEqual({ correct: 5, total: 5, percent: 100 });
  });
});

describe('user progress', () => {
  it('history lists only this user’s attempts, newest first', async () => {
    const other = await createUser(api);
    await startAttempt(api, other.id, quiz.id);
    const a = await startAttempt(api, userId, quiz.id);
    await submitWithScore(api, a.attemptId, quiz, 4);
    const b = await startAttempt(api, userId, quiz.id);

    const res = await api().get(`/users/${userId}/attempts`).expect(200);
    expect(res.body.map((x: { attemptId: string }) => x.attemptId)).toEqual([
      b.attemptId,
      a.attemptId,
    ]);
    expect(res.body[1]).toMatchObject({ status: 'completed', score: { percent: 80 } });
  });

  it('stats aggregate completed attempts only', async () => {
    const quizB = await createQuiz(api, quizInput(5, 'Quiz B'));
    for (const [q, correct] of [
      [quiz, 2],
      [quiz, 5],
      [quizB, 3],
    ] as const) {
      const { attemptId } = await startAttempt(api, userId, q.id);
      await submitWithScore(api, attemptId, q, correct);
    }
    await startAttempt(api, userId, quizB.id); // in progress: counted, but not scored

    const res = await api().get(`/users/${userId}/stats`).expect(200);
    expect(res.body).toEqual({
      userId,
      totalAttempts: 4,
      completedAttempts: 3,
      averageScore: 66.67,
      bestScore: 100,
      quizzesTaken: 2,
    });
  });
});

describe('creation', () => {
  it('rejects a quiz question without exactly one correct option', async () => {
    const input = quizInput(2);
    input.questions[0]?.options.forEach((o) => (o.isCorrect = true));
    const res = await api().post('/quizzes').set(ADMIN_AUTH).send(input).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a duplicate user email (any case) with 409', async () => {
    await createUser(api, { email: 'grace@example.com' });
    const res = await api()
      .post('/users')
      .send({ name: 'Other', email: 'GRACE@example.com' })
      .expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});
