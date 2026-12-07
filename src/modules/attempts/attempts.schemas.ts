import { z } from 'zod';
import type { PublicQuiz } from '../quizzes/quizzes.schemas.js';
import type { Score } from '../users/users.schemas.js';

export const startAttemptBody = z.object({
  userId: z.uuid(),
  quizId: z.uuid(),
});

/** One entry per answered or skipped question; `optionId: null` = skipped. Omitted questions count as wrong. */
export const submitAttemptBody = z.object({
  answers: z
    .array(z.object({ questionId: z.uuid(), optionId: z.uuid().nullable() }))
    .max(500)
    .superRefine((answers, ctx) => {
      const seen = new Set<string>();
      answers.forEach((a, i) => {
        if (seen.has(a.questionId)) {
          ctx.addIssue({
            code: 'custom',
            message: `Question ${a.questionId} is answered more than once`,
            path: [i, 'questionId'],
            input: a,
          });
        }
        seen.add(a.questionId);
      });
    }),
});

export type SubmitAttemptInput = z.infer<typeof submitAttemptBody>;

export interface StartedAttempt {
  attemptId: string;
  userId: string;
  quizId: string;
  status: 'in_progress';
  startedAt: string;
  quiz: PublicQuiz;
}

export interface QuestionResultView {
  questionId: string;
  questionText: string;
  selectedOptionId: string | null;
  correctOptionId: string;
  isCorrect: boolean;
  explanation: string;
}

interface AttemptBase {
  attemptId: string;
  userId: string;
  quizId: string;
  quizTitle: string;
  startedAt: string;
}

/** Before submission: status only, no results (and so no answer key). */
export interface InProgressAttemptView extends AttemptBase {
  status: 'in_progress';
  completedAt: null;
}

export interface CompletedAttemptView extends AttemptBase {
  status: 'completed';
  completedAt: string;
  score: Score;
  performanceMessage: string;
  results: QuestionResultView[];
}

export type AttemptView = InProgressAttemptView | CompletedAttemptView;
