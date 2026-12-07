import type { Clock } from '../../shared/clock.js';
import type { Logger } from '../../shared/logger.js';
import { RETRY_POLICY, nextAttemptAt, type RetryPolicy } from './backoff.js';
import type { EmailService } from './email.service.js';
import { notificationPayloadSchema, renderEmail } from './notification.payload.js';
import type { DueNotification, NotificationsRepository } from './notifications.repository.js';

/** What the submit flow needs: a nudge to deliver now instead of at the next poll. */
export interface Notifier {
  wake(): void;
}

export const noopNotifier: Notifier = { wake: () => undefined };

export interface NotificationWorkerOptions {
  repository: NotificationsRepository;
  emailService: EmailService;
  clock: Clock;
  logger: Logger;
  pollIntervalMs?: number;
  sendTimeoutMs?: number;
  batchSize?: number;
  policy?: RetryPolicy;
}

export interface NotificationWorker extends Notifier {
  start(): void;
  /** Stops polling and waits for an in-flight run to finish. */
  stop(): Promise<void>;
  /** One pass over due notifications. Returns how many were processed. */
  runOnce(): Promise<number>;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Email send timed out after ${String(ms)}ms`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function createNotificationWorker({
  repository,
  emailService,
  clock,
  logger,
  pollIntervalMs = 2_000,
  sendTimeoutMs = 5_000,
  batchSize = 10,
  policy = RETRY_POLICY,
}: NotificationWorkerOptions): NotificationWorker {
  let running = false;
  let timer: NodeJS.Timeout | undefined;
  let inFlight: Promise<number> | undefined;
  let wakeRequested = false;

  async function deliver(n: DueNotification): Promise<void> {
    try {
      const payload = notificationPayloadSchema.parse(JSON.parse(n.payload));
      await withTimeout(emailService.send(renderEmail(payload, n.id)), sendTimeoutMs);
    } catch (err) {
      const error = errorMessage(err);
      if (n.retryCount < policy.maxRetries) {
        const retry = n.retryCount + 1;
        const at = nextAttemptAt(retry, clock.now(), policy).toISOString();
        repository.markRetry(n.id, retry, error, at);
        logger.warn('Notification send failed, will retry', { id: n.id, retry, at, error });
      } else {
        repository.markFailed(n.id, error);
        logger.error('Notification failed permanently', { id: n.id, error });
      }
      return;
    }
    repository.markSent(n.id, clock.now().toISOString());
    logger.info('Notification sent', { id: n.id, attemptId: n.attemptId });
  }

  async function runOnce(): Promise<number> {
    const due = repository.findDue(clock.now().toISOString(), batchSize);
    // Each delivery handles its own failure, so one bad notification can't block the rest.
    const results = await Promise.allSettled(due.map(deliver));
    for (const r of results) {
      if (r.status === 'rejected') {
        logger.error('Notification bookkeeping failed', { error: errorMessage(r.reason) });
      }
    }
    return due.length;
  }

  function schedule(delayMs: number): void {
    if (!running) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      void tick();
    }, delayMs);
  }

  /** Reads and clears a wake() that arrived while a run was in flight. */
  function takeWakeRequest(): boolean {
    const requested = wakeRequested;
    wakeRequested = false;
    return requested;
  }

  async function tick(): Promise<void> {
    timer = undefined;
    let processed = 0;
    inFlight = runOnce();
    try {
      processed = await inFlight;
    } catch (err) {
      logger.error('Notification worker run failed', { error: errorMessage(err) });
    } finally {
      inFlight = undefined;
    }
    // Full batch = likely backlog, or a wake arrived mid-run: go again now. Otherwise idle-poll.
    const again = takeWakeRequest() || processed >= batchSize;
    schedule(again ? 0 : pollIntervalMs);
  }

  return {
    runOnce,

    start(): void {
      if (running) return;
      running = true;
      schedule(0);
    },

    wake(): void {
      if (!running) return;
      if (inFlight) {
        wakeRequested = true;
        return;
      }
      schedule(0);
    },

    async stop(): Promise<void> {
      running = false;
      clearTimeout(timer);
      timer = undefined;
      await inFlight?.catch(() => undefined);
    },
  };
}
