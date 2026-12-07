/**
 * Ordered, append-only list of schema migrations. Index + 1 is the schema version
 * stored in `PRAGMA user_version`. Never edit a migration that has shipped; add a new one.
 *
 * Conventions:
 * - IDs are UUID v4 strings generated in the app (`crypto.randomUUID()`).
 * - Timestamps are ISO 8601 UTC strings, e.g. 2026-12-07T20:03:16.123Z.
 * - Booleans are INTEGER 0/1.
 * - Ordering never relies on IDs (random); use `position` or timestamps.
 */

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const migrations: readonly string[] = [
  /* 1: initial schema */ `
  CREATE TABLE users (
    id          TEXT PRIMARY KEY CHECK (length(id) = 36),
    name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
    email       TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (email LIKE '%_@_%'),
    created_at  TEXT NOT NULL DEFAULT ${NOW}
  ) STRICT;

  -- Quizzes and their children are insert-only (immutable once created).
  CREATE TABLE quizzes (
    id           TEXT PRIMARY KEY CHECK (length(id) = 36),
    title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description  TEXT,
    created_at   TEXT NOT NULL DEFAULT ${NOW}
  ) STRICT;

  CREATE TABLE questions (
    id           TEXT PRIMARY KEY CHECK (length(id) = 36),
    quiz_id      TEXT NOT NULL REFERENCES quizzes (id) ON DELETE CASCADE,
    position     INTEGER NOT NULL CHECK (position >= 1),
    text         TEXT NOT NULL CHECK (length(trim(text)) > 0),
    explanation  TEXT NOT NULL CHECK (length(trim(explanation)) > 0),
    UNIQUE (quiz_id, position),
    -- Parent key for attempt_answers' composite FK (question belongs to the attempt's quiz).
    UNIQUE (id, quiz_id)
  ) STRICT;

  CREATE TABLE options (
    id           TEXT PRIMARY KEY CHECK (length(id) = 36),
    question_id  TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
    position     INTEGER NOT NULL CHECK (position >= 1),
    text         TEXT NOT NULL CHECK (length(trim(text)) > 0),
    -- Answer key. Never selected by public quiz reads.
    is_correct   INTEGER NOT NULL DEFAULT 0 CHECK (is_correct IN (0, 1)),
    UNIQUE (question_id, position),
    -- Parent key for attempt_answers' composite FK (option belongs to the question).
    UNIQUE (id, question_id)
  ) STRICT;

  -- Single-choice: at most one correct option per question (at least one is enforced on create).
  CREATE UNIQUE INDEX options_one_correct_per_question
    ON options (question_id) WHERE is_correct = 1;

  -- Retakes are new rows: deliberately no UNIQUE (user_id, quiz_id).
  CREATE TABLE attempts (
    id                   TEXT PRIMARY KEY CHECK (length(id) = 36),
    user_id              TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    quiz_id              TEXT NOT NULL REFERENCES quizzes (id) ON DELETE RESTRICT,
    status               TEXT NOT NULL DEFAULT 'in_progress'
                           CHECK (status IN ('in_progress', 'completed')),
    started_at           TEXT NOT NULL DEFAULT ${NOW},
    -- Result snapshot, written once on submission.
    completed_at         TEXT,
    correct_count        INTEGER CHECK (correct_count >= 0),
    total_questions      INTEGER CHECK (total_questions > 0),
    score_percent        REAL CHECK (score_percent BETWEEN 0 AND 100),
    performance_message  TEXT,
    CHECK (correct_count <= total_questions),
    -- Result columns are all set iff the attempt is completed.
    CHECK (
      (status = 'in_progress' AND completed_at IS NULL AND correct_count IS NULL
        AND total_questions IS NULL AND score_percent IS NULL AND performance_message IS NULL)
      OR
      (status = 'completed' AND completed_at IS NOT NULL AND correct_count IS NOT NULL
        AND total_questions IS NOT NULL AND score_percent IS NOT NULL AND performance_message IS NOT NULL)
    ),
    -- Parent key for attempt_answers' composite FK.
    UNIQUE (id, quiz_id)
  ) STRICT;

  CREATE INDEX attempts_user_started ON attempts (user_id, started_at);
  CREATE INDEX attempts_quiz ON attempts (quiz_id);

  -- One row per question of the quiz, written on submission.
  -- selected_option_id IS NULL means the question was skipped (scored as wrong).
  CREATE TABLE attempt_answers (
    id                  TEXT PRIMARY KEY CHECK (length(id) = 36),
    attempt_id          TEXT NOT NULL,
    quiz_id             TEXT NOT NULL,
    question_id         TEXT NOT NULL,
    selected_option_id  TEXT,
    is_correct          INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
    UNIQUE (attempt_id, question_id),
    CHECK (selected_option_id IS NOT NULL OR is_correct = 0),
    FOREIGN KEY (attempt_id, quiz_id) REFERENCES attempts (id, quiz_id) ON DELETE CASCADE,
    FOREIGN KEY (question_id, quiz_id) REFERENCES questions (id, quiz_id),
    -- Ignored by SQLite when selected_option_id IS NULL (skipped question).
    FOREIGN KEY (selected_option_id, question_id) REFERENCES options (id, question_id)
  ) STRICT;

  -- Transactional outbox: inserted in the same transaction as the submission,
  -- delivered later by a background worker.
  CREATE TABLE notifications (
    id               TEXT PRIMARY KEY CHECK (length(id) = 36),
    attempt_id       TEXT NOT NULL UNIQUE REFERENCES attempts (id) ON DELETE CASCADE,
    status           TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'sent', 'failed')),
    retry_count      INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
    last_error       TEXT,
    payload          TEXT NOT NULL CHECK (json_valid(payload)),
    created_at       TEXT NOT NULL DEFAULT ${NOW},
    next_attempt_at  TEXT NOT NULL DEFAULT ${NOW},
    sent_at          TEXT,
    CHECK ((status = 'sent') = (sent_at IS NOT NULL))
  ) STRICT;

  CREATE INDEX notifications_due ON notifications (status, next_attempt_at);
  `,
];
