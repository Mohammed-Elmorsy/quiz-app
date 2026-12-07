import type { Db } from '../../db/connection.js';
import type {
  AnswerKeyQuestion,
  PublicQuestion,
  PublicQuiz,
  QuizSummary,
} from './quizzes.schemas.js';

export interface NewQuizRecord {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  questions: {
    id: string;
    text: string;
    explanation: string;
    options: { id: string; text: string; isCorrect: boolean }[];
  }[];
}

interface QuizRow {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
}

export type QuizzesRepository = ReturnType<typeof createQuizzesRepository>;

export function createQuizzesRepository(db: Db) {
  const insertQuizStmt = db.prepare<[string, string, string | null, string]>(
    'INSERT INTO quizzes (id, title, description, created_at) VALUES (?, ?, ?, ?)',
  );
  const insertQuestionStmt = db.prepare<[string, string, number, string, string]>(
    'INSERT INTO questions (id, quiz_id, position, text, explanation) VALUES (?, ?, ?, ?, ?)',
  );
  const insertOptionStmt = db.prepare<[string, string, number, string, number]>(
    'INSERT INTO options (id, question_id, position, text, is_correct) VALUES (?, ?, ?, ?, ?)',
  );

  const listStmt = db.prepare<[], QuizSummary>(`
    SELECT q.id, q.title, q.description, q.created_at AS createdAt,
           (SELECT count(*) FROM questions WHERE quiz_id = q.id) AS questionCount
    FROM quizzes q
    ORDER BY q.created_at, q.rowid`);

  const findQuizStmt = db.prepare<[string], QuizRow>(
    'SELECT id, title, description, created_at AS createdAt FROM quizzes WHERE id = ?',
  );
  const questionsStmt = db.prepare<[string], Omit<PublicQuestion, 'options'>>(
    'SELECT id, position, text FROM questions WHERE quiz_id = ? ORDER BY position',
  );
  // Public read: is_correct is intentionally not selected.
  const publicOptionsStmt = db.prepare<
    [string],
    { id: string; questionId: string; position: number; text: string }
  >(`
    SELECT o.id, o.question_id AS questionId, o.position, o.text
    FROM options o JOIN questions q ON q.id = o.question_id
    WHERE q.quiz_id = ?
    ORDER BY q.position, o.position`);

  const answerKeyOptionsStmt = db.prepare<
    [string],
    { questionId: string; position: number; optionId: string; isCorrect: number }
  >(`
    SELECT q.id AS questionId, q.position, o.id AS optionId, o.is_correct AS isCorrect
    FROM questions q JOIN options o ON o.question_id = q.id
    WHERE q.quiz_id = ?
    ORDER BY q.position, o.position`);

  return {
    insert: db.transaction((quiz: NewQuizRecord): void => {
      insertQuizStmt.run(quiz.id, quiz.title, quiz.description, quiz.createdAt);
      quiz.questions.forEach((question, qi) => {
        insertQuestionStmt.run(question.id, quiz.id, qi + 1, question.text, question.explanation);
        question.options.forEach((option, oi) => {
          insertOptionStmt.run(
            option.id,
            question.id,
            oi + 1,
            option.text,
            option.isCorrect ? 1 : 0,
          );
        });
      });
    }),

    listSummaries(): QuizSummary[] {
      return listStmt.all();
    },

    /** The quiz as users see it while taking it: no answer key, no explanations. */
    findPublicQuiz(id: string): PublicQuiz | undefined {
      const quiz = findQuizStmt.get(id);
      if (!quiz) return undefined;

      const questions: PublicQuestion[] = questionsStmt.all(id).map((q) => ({ ...q, options: [] }));
      const byId = new Map(questions.map((q) => [q.id, q]));
      for (const { questionId, ...option } of publicOptionsStmt.all(id)) {
        byId.get(questionId)?.options.push(option);
      }
      return { ...quiz, questions };
    },

    exists(id: string): boolean {
      return findQuizStmt.get(id) !== undefined;
    },

    /** Grading data for scoring and validation. Internal only. */
    findAnswerKey(quizId: string): AnswerKeyQuestion[] {
      const byId = new Map<string, AnswerKeyQuestion>();
      for (const row of answerKeyOptionsStmt.all(quizId)) {
        let question = byId.get(row.questionId);
        if (!question) {
          question = {
            id: row.questionId,
            position: row.position,
            correctOptionId: '',
            optionIds: new Set(),
          };
          byId.set(row.questionId, question);
        }
        question.optionIds.add(row.optionId);
        if (row.isCorrect === 1) question.correctOptionId = row.optionId;
      }
      return [...byId.values()];
    },
  };
}
