import type { Db } from '../../db/connection.js';
import type { NotificationPayload } from './notification.payload.js';

export interface DueNotification {
  id: string;
  attemptId: string;
  retryCount: number;
  /** Raw JSON; validated by the worker. */
  payload: string;
}

export type NotificationsRepository = ReturnType<typeof createNotificationsRepository>;

/** Data access only: every decision (retry vs. fail, timing) is made by the worker. */
export function createNotificationsRepository(db: Db) {
  const enqueueStmt = db.prepare<[string, string, string, string, string]>(`
    INSERT INTO notifications (id, attempt_id, payload, created_at, next_attempt_at)
    VALUES (?, ?, ?, ?, ?)`);
  const findDueStmt = db.prepare<[string, number], DueNotification>(`
    SELECT id, attempt_id AS attemptId, retry_count AS retryCount, payload
    FROM notifications
    WHERE status = 'pending' AND next_attempt_at <= ?
    ORDER BY next_attempt_at
    LIMIT ?`);
  // Every update is guarded by status = 'pending': a row leaves pending at most once.
  const markSentStmt = db.prepare<[string, string]>(`
    UPDATE notifications SET status = 'sent', sent_at = ?
    WHERE id = ? AND status = 'pending'`);
  const markRetryStmt = db.prepare<[number, string, string, string]>(`
    UPDATE notifications SET retry_count = ?, last_error = ?, next_attempt_at = ?
    WHERE id = ? AND status = 'pending'`);
  const markFailedStmt = db.prepare<[string, string]>(`
    UPDATE notifications SET status = 'failed', last_error = ?
    WHERE id = ? AND status = 'pending'`);

  return {
    /** Call inside the submission transaction. Due immediately (`createdAt`). */
    enqueue(n: { id: string; attemptId: string; payload: NotificationPayload; createdAt: string }) {
      enqueueStmt.run(n.id, n.attemptId, JSON.stringify(n.payload), n.createdAt, n.createdAt);
    },

    findDue(now: string, limit: number): DueNotification[] {
      return findDueStmt.all(now, limit);
    },

    markSent(id: string, sentAt: string): void {
      markSentStmt.run(sentAt, id);
    },

    markRetry(id: string, retryCount: number, error: string, nextAttemptAt: string): void {
      markRetryStmt.run(retryCount, error, nextAttemptAt, id);
    },

    markFailed(id: string, error: string): void {
      markFailedStmt.run(error, id);
    },
  };
}
