import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type Db } from '../../../src/db/connection.js';
import { SEED_QUIZZES, SEED_USERS, seedDatabase } from '../../../src/db/seed.js';
import { createQuizBody } from '../../../src/modules/quizzes/quizzes.schemas.js';

let db: Db;

const count = (table: string): number =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

beforeEach(() => {
  db = openDatabase(':memory:');
});

describe('seed data', () => {
  it('has at least 2 quizzes with 5+ questions each, all valid quiz input', () => {
    expect(SEED_QUIZZES.length).toBeGreaterThanOrEqual(2);
    for (const quiz of SEED_QUIZZES) {
      expect(quiz.questions.length).toBeGreaterThanOrEqual(5);
      // Same rules as POST /quizzes: exactly one correct option, explanations, 2+ options.
      expect(createQuizBody.safeParse(quiz).success).toBe(true);
    }
  });
});

describe('seedDatabase', () => {
  it('loads the seed users and quizzes', () => {
    seedDatabase(db);

    expect(count('users')).toBe(SEED_USERS.length);
    expect(count('quizzes')).toBe(SEED_QUIZZES.length);
    const perQuiz = db.prepare('SELECT count(*) AS n FROM questions GROUP BY quiz_id').all() as {
      n: number;
    }[];
    expect(perQuiz.every((r) => r.n >= 5)).toBe(true);
  });

  it('is idempotent: running it again adds nothing', () => {
    seedDatabase(db);
    const before = ['users', 'quizzes', 'questions', 'options'].map(count);
    seedDatabase(db);
    expect(['users', 'quizzes', 'questions', 'options'].map(count)).toEqual(before);
  });
});
