import type { Db } from '../../db/connection.js';
import type { AttemptHistoryItem, User, UserStats } from './users.schemas.js';

interface HistoryRow {
  attemptId: string;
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

type StatsRow = Omit<UserStats, 'userId'>;

export type UsersRepository = ReturnType<typeof createUsersRepository>;

export function createUsersRepository(db: Db) {
  const insertStmt = db.prepare<[string, string, string, string]>(
    'INSERT INTO users (id, name, email, created_at) VALUES (?, ?, ?, ?)',
  );
  const findStmt = db.prepare<[string], User>(
    'SELECT id, name, email, created_at AS createdAt FROM users WHERE id = ?',
  );
  // rowid breaks ties between attempts started in the same millisecond.
  const historyStmt = db.prepare<[string], HistoryRow>(`
    SELECT a.id AS attemptId, a.quiz_id AS quizId, q.title AS quizTitle, a.status,
           a.started_at AS startedAt, a.completed_at AS completedAt,
           a.correct_count AS correctCount, a.total_questions AS totalQuestions,
           a.score_percent AS scorePercent, a.performance_message AS performanceMessage
    FROM attempts a JOIN quizzes q ON q.id = a.quiz_id
    WHERE a.user_id = ?
    ORDER BY a.started_at DESC, a.rowid DESC`);
  // Score columns are NULL for in-progress attempts, so avg/max only see completed ones.
  const statsStmt = db.prepare<[string], StatsRow>(`
    SELECT count(*) AS totalAttempts,
           count(*) FILTER (WHERE status = 'completed') AS completedAttempts,
           round(avg(score_percent), 2) AS averageScore,
           max(score_percent) AS bestScore,
           count(DISTINCT quiz_id) FILTER (WHERE status = 'completed') AS quizzesTaken
    FROM attempts WHERE user_id = ?`);

  return {
    insert(user: User): void {
      insertStmt.run(user.id, user.name, user.email, user.createdAt);
    },

    findById(id: string): User | undefined {
      return findStmt.get(id);
    },

    listAttempts(userId: string): AttemptHistoryItem[] {
      return historyStmt
        .all(userId)
        .map(({ correctCount, totalQuestions, scorePercent, ...row }): AttemptHistoryItem => ({
          ...row,
          score:
            correctCount === null || totalQuestions === null || scorePercent === null
              ? null
              : { correct: correctCount, total: totalQuestions, percent: scorePercent },
        }));
    },

    stats(userId: string): StatsRow {
      const row = statsStmt.get(userId);
      if (!row) throw new Error('Aggregate query returned no row');
      return row;
    },
  };
}
