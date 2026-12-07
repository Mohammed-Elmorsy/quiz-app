import { z } from 'zod';

const optionInput = z.object({
  text: z.string().trim().min(1).max(500),
  isCorrect: z.boolean(),
});

const questionInput = z
  .object({
    text: z.string().trim().min(1).max(1000),
    explanation: z.string().trim().min(1).max(2000),
    options: z.array(optionInput).min(2).max(10),
  })
  .refine((q) => q.options.filter((o) => o.isCorrect).length === 1, {
    error: 'Each question must have exactly one correct option',
    path: ['options'],
  });

/** Question and option order in the request is their display order. */
export const createQuizBody = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  questions: z.array(questionInput).min(1).max(100),
});

export type CreateQuizInput = z.infer<typeof createQuizBody>;

// ---- Responses ----
// Public shapes deliberately have NO answer-key fields (isCorrect, correctOptionId, explanation).

export interface PublicOption {
  id: string;
  position: number;
  text: string;
}

export interface PublicQuestion {
  id: string;
  position: number;
  text: string;
  options: PublicOption[];
}

export interface PublicQuiz {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  questions: PublicQuestion[];
}

export interface QuizSummary {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  questionCount: number;
}

// ---- Internal only: grading data. Never returned before an attempt is completed. ----

export interface AnswerKeyQuestion {
  id: string;
  position: number;
  correctOptionId: string;
  optionIds: Set<string>;
}
