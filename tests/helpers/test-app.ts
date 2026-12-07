import request from 'supertest';
import { createApp, type AppDeps } from '../../src/app.js';
import { openDatabase } from '../../src/db/connection.js';
import { silentLogger } from '../../src/shared/logger.js';

export const TEST_ADMIN_KEY = 'test-admin-key-0123456789abcdef0123456789';
export const ADMIN_AUTH = { Authorization: `Bearer ${TEST_ADMIN_KEY}` };

/**
 * A fresh app on an isolated in-memory database, with admin endpoints enabled via TEST_ADMIN_KEY.
 * Dependencies other than the DB can be overridden (e.g. `adminApiKey: undefined` to disable admin).
 */
export function createTestApp(overrides: Omit<Partial<AppDeps>, 'db'> = {}) {
  const db = openDatabase(':memory:');
  const app = createApp({ db, logger: silentLogger, adminApiKey: TEST_ADMIN_KEY, ...overrides });
  return { app, db, api: () => request(app) };
}

export type TestApi = ReturnType<typeof createTestApp>['api'];

let emailCounter = 0;

export async function createUser(api: TestApi, overrides: { name?: string; email?: string } = {}) {
  emailCounter += 1;
  const res = await api()
    .post('/users')
    .send({ name: 'Ada Lovelace', email: `ada${String(emailCounter)}@example.com`, ...overrides })
    .expect(201);
  return res.body as { id: string; name: string; email: string };
}

/**
 * Quiz input where, for question N (1-based), the correct option is "Correct N"
 * and it sits at a different position per question so tests can't rely on "always first".
 */
export function quizInput(questionCount = 5, title = 'LLM Fundamentals') {
  return {
    title,
    description: 'Core concepts of large language models',
    questions: Array.from({ length: questionCount }, (_, i) => {
      const n = i + 1;
      const correctIndex = i % 3;
      return {
        text: `Question ${String(n)}?`,
        explanation: `Explanation ${String(n)}.`,
        options: [0, 1, 2].map((o) =>
          o === correctIndex
            ? { text: `Correct ${String(n)}`, isCorrect: true }
            : { text: `Wrong ${String(n)}.${String(o)}`, isCorrect: false },
        ),
      };
    }),
  };
}

export interface PublicQuiz {
  id: string;
  title: string;
  description: string | null;
  questions: {
    id: string;
    position: number;
    text: string;
    options: { id: string; position: number; text: string }[];
  }[];
}

export async function createQuiz(api: TestApi, input = quizInput()) {
  const res = await api().post('/quizzes').set(ADMIN_AUTH).send(input).expect(201);
  return res.body as PublicQuiz;
}

/** Option ids, by question, for the correct and a wrong answer (identified by option text). */
export function answerKey(quiz: PublicQuiz) {
  return quiz.questions.map((q) => {
    const correct = q.options.find((o) => o.text.startsWith('Correct'));
    const wrong = q.options.find((o) => o.text.startsWith('Wrong'));
    if (!correct || !wrong) throw new Error('fixture quiz must have correct and wrong options');
    return { questionId: q.id, correctOptionId: correct.id, wrongOptionId: wrong.id };
  });
}

export async function startAttempt(api: TestApi, userId: string, quizId: string) {
  const res = await api().post('/attempts').send({ userId, quizId }).expect(201);
  return res.body as { attemptId: string; quiz: PublicQuiz };
}

/** Submits answers where the first `correctCount` questions are right and the rest wrong. */
export async function submitWithScore(
  api: TestApi,
  attemptId: string,
  quiz: PublicQuiz,
  correctCount: number,
) {
  const answers = answerKey(quiz).map((k, i) => ({
    questionId: k.questionId,
    optionId: i < correctCount ? k.correctOptionId : k.wrongOptionId,
  }));
  return api().post(`/attempts/${attemptId}/submit`).send({ answers }).expect(200);
}

/** Every object key anywhere in a JSON value. */
export function allKeys(value: unknown): Set<string> {
  const keys = new Set<string>();
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach(walk);
    } else if (v !== null && typeof v === 'object') {
      for (const [k, child] of Object.entries(v)) {
        keys.add(k);
        walk(child);
      }
    }
  };
  walk(value);
  return keys;
}

/** Field names that would reveal the answer key. */
export const ANSWER_KEY_FIELDS = [
  'isCorrect',
  'is_correct',
  'correct',
  'correctOptionId',
  'correctAnswer',
  'explanation',
];

export function expectNoAnswerKey(body: unknown): void {
  const leaked = ANSWER_KEY_FIELDS.filter((f) => allKeys(body).has(f));
  if (leaked.length > 0) {
    throw new Error(`Response leaks answer-key fields: ${leaked.join(', ')}`);
  }
}
