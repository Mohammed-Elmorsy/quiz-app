import { z } from 'zod';
import type { EmailMessage } from './email.service.js';

/** Snapshot stored with the notification at submission time; the worker needs nothing else. */
export const notificationPayloadSchema = z.object({
  userName: z.string(),
  userEmail: z.string(),
  quizTitle: z.string(),
  correct: z.number().int(),
  total: z.number().int(),
  percent: z.number(),
  performanceMessage: z.string(),
  completedAt: z.string(),
});

export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;

export function renderEmail(payload: NotificationPayload, notificationId: string): EmailMessage {
  const score = `${String(payload.correct)}/${String(payload.total)}`;
  const percent = `${String(payload.percent)}%`;
  return {
    to: payload.userEmail,
    idempotencyKey: notificationId,
    subject: `Your results for "${payload.quizTitle}": ${score} (${percent})`,
    text: [
      `Hi ${payload.userName} (${payload.userEmail}),`,
      '',
      `You completed "${payload.quizTitle}" at ${payload.completedAt}.`,
      `Score: ${score} (${percent})`,
      payload.performanceMessage,
    ].join('\n'),
  };
}
