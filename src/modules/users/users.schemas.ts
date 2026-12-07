import { z } from 'zod';

export const createUserBody = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254),
});

export type CreateUserInput = z.infer<typeof createUserBody>;

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface Score {
  correct: number;
  total: number;
  percent: number;
}

export interface AttemptHistoryItem {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  status: 'in_progress' | 'completed';
  startedAt: string;
  completedAt: string | null;
  score: Score | null;
  performanceMessage: string | null;
}

export interface UserStats {
  userId: string;
  totalAttempts: number;
  completedAttempts: number;
  /** Mean of completed attempts' percentages, 2 decimals; null if none completed. */
  averageScore: number | null;
  bestScore: number | null;
  /** Distinct quizzes with at least one completed attempt. */
  quizzesTaken: number;
}
