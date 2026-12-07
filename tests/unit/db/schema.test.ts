import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { migrate, openDatabase, type Db } from '../../../src/db/connection.js';
import { migrations } from '../../../src/db/migrations.js';

let db: Db;

beforeEach(() => {
  db = openDatabase(':memory:');
});

const insertUser = (email = `${randomUUID()}@example.com`): string => {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, name, email) VALUES (?, ?, ?)').run(id, 'Ada', email);
  return id;
};

const insertQuiz = (): string => {
  const id = randomUUID();
  db.prepare('INSERT INTO quizzes (id, title) VALUES (?, ?)').run(id, 'AI basics');
  return id;
};

const insertQuestion = (quizId: string, position = 1): string => {
  const id = randomUUID();
  db.prepare(
    'INSERT INTO questions (id, quiz_id, position, text, explanation) VALUES (?, ?, ?, ?, ?)',
  ).run(id, quizId, position, 'What is a token?', 'A unit of text.');
  return id;
};

const insertOption = (questionId: string, position: number, isCorrect: 0 | 1 = 0): string => {
  const id = randomUUID();
  db.prepare(
    'INSERT INTO options (id, question_id, position, text, is_correct) VALUES (?, ?, ?, ?, ?)',
  ).run(id, questionId, position, `Option ${String(position)}`, isCorrect);
  return id;
};

const insertAttempt = (userId: string, quizId: string): string => {
  const id = randomUUID();
  db.prepare('INSERT INTO attempts (id, user_id, quiz_id) VALUES (?, ?, ?)').run(
    id,
    userId,
    quizId,
  );
  return id;
};

const insertAnswer = (
  attemptId: string,
  quizId: string,
  questionId: string,
  optionId: string | null,
  isCorrect: 0 | 1,
): void => {
  db.prepare(
    `INSERT INTO attempt_answers (id, attempt_id, quiz_id, question_id, selected_option_id, is_correct)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(randomUUID(), attemptId, quizId, questionId, optionId, isCorrect);
};

describe('migrations', () => {
  it('sets user_version to the latest migration and is idempotent', () => {
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
    expect(() => {
      migrate(db);
    }).not.toThrow();
    expect(db.pragma('user_version', { simple: true })).toBe(migrations.length);
  });

  it('enables foreign key enforcement', () => {
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  });
});

describe('users', () => {
  it('rejects duplicate emails case-insensitively', () => {
    insertUser('ada@example.com');
    expect(() => insertUser('ADA@example.com')).toThrow(/UNIQUE/);
  });
});

describe('questions and options', () => {
  it('rejects two questions at the same position in a quiz', () => {
    const quizId = insertQuiz();
    insertQuestion(quizId, 1);
    expect(() => insertQuestion(quizId, 1)).toThrow(/UNIQUE/);
  });

  it('allows at most one correct option per question', () => {
    const questionId = insertQuestion(insertQuiz());
    insertOption(questionId, 1, 1);
    expect(() => insertOption(questionId, 2, 1)).toThrow(/UNIQUE/);
  });
});

describe('attempts', () => {
  it('allows retakes: multiple attempts for the same user and quiz', () => {
    const userId = insertUser();
    const quizId = insertQuiz();
    insertAttempt(userId, quizId);
    insertAttempt(userId, quizId);
    const { n } = db.prepare('SELECT count(*) AS n FROM attempts').get() as { n: number };
    expect(n).toBe(2);
  });

  it('rejects a completed attempt without its result snapshot', () => {
    const attemptId = insertAttempt(insertUser(), insertQuiz());
    expect(() =>
      db.prepare(`UPDATE attempts SET status = 'completed' WHERE id = ?`).run(attemptId),
    ).toThrow(/CHECK/);
  });
});

describe('attempt_answers', () => {
  const setup = () => {
    const quizId = insertQuiz();
    const questionId = insertQuestion(quizId);
    const correctId = insertOption(questionId, 1, 1);
    const attemptId = insertAttempt(insertUser(), quizId);
    return { quizId, questionId, correctId, attemptId };
  };

  it('records a skipped question as NULL selection scored wrong', () => {
    const { quizId, questionId, attemptId } = setup();
    expect(() => {
      insertAnswer(attemptId, quizId, questionId, null, 0);
    }).not.toThrow();
  });

  it('rejects a skipped question marked correct', () => {
    const { quizId, questionId, attemptId } = setup();
    expect(() => {
      insertAnswer(attemptId, quizId, questionId, null, 1);
    }).toThrow(/CHECK/);
  });

  it('rejects two answers to the same question in one attempt', () => {
    const { quizId, questionId, correctId, attemptId } = setup();
    insertAnswer(attemptId, quizId, questionId, correctId, 1);
    expect(() => {
      insertAnswer(attemptId, quizId, questionId, null, 0);
    }).toThrow(/UNIQUE/);
  });

  it('rejects an option that belongs to a different question', () => {
    const { quizId, questionId, attemptId } = setup();
    const otherQuestionId = insertQuestion(quizId, 2);
    const foreignOptionId = insertOption(otherQuestionId, 1, 1);
    expect(() => {
      insertAnswer(attemptId, quizId, questionId, foreignOptionId, 1);
    }).toThrow(/FOREIGN KEY/);
  });

  it("rejects a question that is not part of the attempt's quiz", () => {
    const { quizId, attemptId } = setup();
    const otherQuizQuestionId = insertQuestion(insertQuiz());
    expect(() => {
      insertAnswer(attemptId, quizId, otherQuizQuestionId, null, 0);
    }).toThrow(/FOREIGN KEY/);
  });
});

describe('notifications', () => {
  const insertNotification = (attemptId: string, payload = '{}'): void => {
    db.prepare('INSERT INTO notifications (id, attempt_id, payload) VALUES (?, ?, ?)').run(
      randomUUID(),
      attemptId,
      payload,
    );
  };

  it('allows exactly one notification per attempt', () => {
    const attemptId = insertAttempt(insertUser(), insertQuiz());
    insertNotification(attemptId);
    expect(() => {
      insertNotification(attemptId);
    }).toThrow(/UNIQUE/);
  });

  it('rejects an invalid JSON payload', () => {
    const attemptId = insertAttempt(insertUser(), insertQuiz());
    expect(() => {
      insertNotification(attemptId, 'not json');
    }).toThrow(/CHECK/);
  });

  it('requires sent_at exactly when status is sent', () => {
    const attemptId = insertAttempt(insertUser(), insertQuiz());
    insertNotification(attemptId);
    expect(() =>
      db.prepare(`UPDATE notifications SET status = 'sent' WHERE attempt_id = ?`).run(attemptId),
    ).toThrow(/CHECK/);
  });
});
