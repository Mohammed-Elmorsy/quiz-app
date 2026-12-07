import type { Db } from '../../db/connection.js';
import type { Clock } from '../../shared/clock.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type ErrorDetail,
} from '../../shared/errors.js';
import { newId } from '../../shared/ids.js';
import type { Logger } from '../../shared/logger.js';
import type { Notifier } from '../notifications/notification.worker.js';
import type { NotificationsRepository } from '../notifications/notifications.repository.js';
import type { QuizzesRepository } from '../quizzes/quizzes.repository.js';
import type { AnswerKeyQuestion } from '../quizzes/quizzes.schemas.js';
import type { UsersRepository } from '../users/users.repository.js';
import type { AttemptRow, AttemptsRepository } from './attempts.repository.js';
import type { AttemptView, StartedAttempt, SubmitAttemptInput } from './attempts.schemas.js';
import { performanceMessage } from './performance.js';
import { scoreAttempt } from './scoring.js';

export interface AttemptsServiceDeps {
  db: Db;
  attempts: AttemptsRepository;
  quizzes: QuizzesRepository;
  users: UsersRepository;
  notifications: NotificationsRepository;
  notifier: Notifier;
  clock: Clock;
  logger: Logger;
}

export type AttemptsService = ReturnType<typeof createAttemptsService>;

/** Every answer must reference a question of this quiz and, if not skipped, one of its options. */
function validateAgainstQuiz(
  answers: SubmitAttemptInput['answers'],
  answerKey: readonly AnswerKeyQuestion[],
): void {
  const questions = new Map(answerKey.map((q) => [q.id, q]));
  const details: ErrorDetail[] = [];

  answers.forEach((a, i) => {
    const question = questions.get(a.questionId);
    if (!question) {
      details.push({
        path: `answers.${String(i)}.questionId`,
        message: 'Question is not part of this quiz',
      });
    } else if (a.optionId !== null && !question.optionIds.has(a.optionId)) {
      details.push({
        path: `answers.${String(i)}.optionId`,
        message: 'Option does not belong to this question',
      });
    }
  });

  if (details.length > 0) throw new ValidationError('Submission does not match the quiz', details);
}

export function createAttemptsService({
  db,
  attempts,
  quizzes,
  users,
  notifications,
  notifier,
  clock,
  logger,
}: AttemptsServiceDeps) {
  const toView = (row: AttemptRow): AttemptView => {
    const base = {
      attemptId: row.id,
      userId: row.userId,
      quizId: row.quizId,
      quizTitle: row.quizTitle,
      startedAt: row.startedAt,
    };
    if (row.status === 'in_progress') {
      return { ...base, status: 'in_progress', completedAt: null };
    }
    if (
      row.completedAt === null ||
      row.correctCount === null ||
      row.totalQuestions === null ||
      row.scorePercent === null ||
      row.performanceMessage === null
    ) {
      throw new Error(`Completed attempt ${row.id} is missing its result snapshot`);
    }
    return {
      ...base,
      status: 'completed',
      completedAt: row.completedAt,
      score: { correct: row.correctCount, total: row.totalQuestions, percent: row.scorePercent },
      performanceMessage: row.performanceMessage,
      results: attempts.findResults(row.id),
    };
  };

  const findAttempt = (attemptId: string): AttemptRow => {
    const row = attempts.findById(attemptId);
    if (!row) throw new NotFoundError(`Attempt ${attemptId} not found`);
    return row;
  };

  return {
    start(userId: string, quizId: string): StartedAttempt {
      if (!users.findById(userId)) throw new NotFoundError(`User ${userId} not found`);
      const quiz = quizzes.findPublicQuiz(quizId);
      if (!quiz) throw new NotFoundError(`Quiz ${quizId} not found`);

      const attempt = { id: newId(), userId, quizId, startedAt: clock.now().toISOString() };
      attempts.insert(attempt);
      return {
        attemptId: attempt.id,
        userId,
        quizId,
        status: 'in_progress',
        startedAt: attempt.startedAt,
        quiz,
      };
    },

    get(attemptId: string): AttemptView {
      return toView(findAttempt(attemptId));
    },

    /**
     * Validates, scores and stores the submission atomically together with its notification
     * (outbox): any error rolls everything back, leaving the attempt in progress.
     * IMMEDIATE takes the write lock up front. Email delivery happens later, in the worker.
     */
    submit(attemptId: string, input: SubmitAttemptInput): AttemptView {
      const view = db
        .transaction(() => {
          const attempt = findAttempt(attemptId);
          if (attempt.status === 'completed') {
            throw new ConflictError(`Attempt ${attemptId} has already been submitted`);
          }

          const answerKey = quizzes.findAnswerKey(attempt.quizId);
          validateAgainstQuiz(input.answers, answerKey);

          const score = scoreAttempt(
            answerKey.map((q) => ({ id: q.id, correctOptionId: q.correctOptionId })),
            input.answers,
          );

          attempts.insertAnswers(
            score.results.map((r) => ({
              id: newId(),
              attemptId,
              quizId: attempt.quizId,
              questionId: r.questionId,
              selectedOptionId: r.selectedOptionId,
              isCorrect: r.isCorrect,
            })),
          );

          const completedAt = clock.now().toISOString();
          const message = performanceMessage(score.scorePercent);
          const completed = attempts.complete({
            attemptId,
            completedAt,
            correctCount: score.correctCount,
            totalQuestions: score.totalQuestions,
            scorePercent: score.scorePercent,
            performanceMessage: message,
          });
          if (!completed) {
            throw new ConflictError(`Attempt ${attemptId} has already been submitted`);
          }

          const user = users.findById(attempt.userId);
          if (!user) throw new Error(`User ${attempt.userId} of attempt ${attemptId} not found`);
          notifications.enqueue({
            id: newId(),
            attemptId,
            createdAt: completedAt,
            payload: {
              userName: user.name,
              userEmail: user.email,
              quizTitle: attempt.quizTitle,
              correct: score.correctCount,
              total: score.totalQuestions,
              percent: score.scorePercent,
              performanceMessage: message,
              completedAt,
            },
          });

          return toView(findAttempt(attemptId));
        })
        .immediate();

      // After commit. Best effort only: the worker also polls, so a failed wake just delays delivery.
      try {
        notifier.wake();
      } catch (err) {
        logger.warn('Could not wake notification worker', {
          attemptId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return view;
    },
  };
}
