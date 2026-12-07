import type { Db } from '../../db/connection.js';
import type { QuestionResultView } from './attempts.schemas.js';

export interface AttemptRow {
  id: string;
  userId: string;
  quizId: string;
  quizTitle: string;
  status: 'in_progress' | 'completed';
  startedAt: string;
  completedAt: string | null;
  correctCount: number | null;
  totalQuestions: number | null;
  scorePercent: number | null;
  performanceMessage: string | null;
}

export interface AnswerRecord {
  id: string;
  attemptId: string;
  quizId: string;
  questionId: string;
  selectedOptionId: string | null;
  isCorrect: boolean;
}

export interface CompletionRecord {
  attemptId: string;
  completedAt: string;
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  performanceMessage: string;
}

export type AttemptsRepository = ReturnType<typeof createAttemptsRepository>;

export function createAttemptsRepository(db: Db) {
  const insertStmt = db.prepare<[string, string, string, string]>(
    'INSERT INTO attempts (id, user_id, quiz_id, started_at) VALUES (?, ?, ?, ?)',
  );
  const findStmt = db.prepare<[string], AttemptRow>(`
    SELECT a.id, a.user_id AS userId, a.quiz_id AS quizId, q.title AS quizTitle, a.status,
           a.started_at AS startedAt, a.completed_at AS completedAt,
           a.correct_count AS correctCount, a.total_questions AS totalQuestions,
           a.score_percent AS scorePercent, a.performance_message AS performanceMessage
    FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
    WHERE a.id = ?`);
  const insertAnswerStmt = db.prepare<[string, string, string, string, string | null, number]>(`
    INSERT INTO attempt_answers (id, attempt_id, quiz_id, question_id, selected_option_id, is_correct)
    VALUES (?, ?, ?, ?, ?, ?)`);
  // Guarded transition: only an in-progress attempt can be completed (exactly once).
  const completeStmt = db.prepare<[string, number, number, number, string, string]>(`
    UPDATE attempts
    SET status = 'completed', completed_at = ?, correct_count = ?, total_questions = ?,
        score_percent = ?, performance_message = ?
    WHERE id = ? AND status = 'in_progress'`);
  const resultsStmt = db.prepare<
    [string],
    Omit<QuestionResultView, 'isCorrect'> & { isCorrect: number }
  >(`
    SELECT q.id AS questionId, q.text AS questionText, aa.selected_option_id AS selectedOptionId,
           o.id AS correctOptionId, aa.is_correct AS isCorrect, q.explanation
    FROM attempt_answers aa
    JOIN questions q ON q.id = aa.question_id
    JOIN options o ON o.question_id = q.id AND o.is_correct = 1
    WHERE aa.attempt_id = ?
    ORDER BY q.position`);

  return {
    insert(attempt: { id: string; userId: string; quizId: string; startedAt: string }): void {
      insertStmt.run(attempt.id, attempt.userId, attempt.quizId, attempt.startedAt);
    },

    findById(id: string): AttemptRow | undefined {
      return findStmt.get(id);
    },

    insertAnswers(answers: readonly AnswerRecord[]): void {
      for (const a of answers) {
        insertAnswerStmt.run(
          a.id,
          a.attemptId,
          a.quizId,
          a.questionId,
          a.selectedOptionId,
          a.isCorrect ? 1 : 0,
        );
      }
    },

    /** Returns false if the attempt was not in progress (already completed). */
    complete(c: CompletionRecord): boolean {
      const { changes } = completeStmt.run(
        c.completedAt,
        c.correctCount,
        c.totalQuestions,
        c.scorePercent,
        c.performanceMessage,
        c.attemptId,
      );
      return changes === 1;
    },

    /** Per-question results, including the answer key. Only for completed attempts. */
    findResults(attemptId: string): QuestionResultView[] {
      return resultsStmt.all(attemptId).map((r) => ({ ...r, isCorrect: r.isCorrect === 1 }));
    },
  };
}
