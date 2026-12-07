# Quiz App API

A RESTful API for a quiz application about AI development concepts. Users take multiple-choice
quizzes, submit their answers, get a score with a per-question breakdown and a performance
message, and track their progress over time. Completing a quiz triggers an asynchronous (mocked)
email notification with a results summary, delivered by a background worker with retries.

## Contents

- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [API reference](#api-reference)
- [Seed data](#seed-data)
- [Scoring and performance messages](#scoring-and-performance-messages)
- [Asynchronous notifications](#asynchronous-notifications)
- [Data model](#data-model)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Design decisions and trade-offs](#design-decisions-and-trade-offs)
- [Conventions](#conventions)

## Tech stack

| Concern    | Choice                                              |
| ---------- | --------------------------------------------------- |
| Runtime    | Node.js ≥ 22.12, TypeScript (strict, ESM)           |
| HTTP       | Express 5                                           |
| Database   | SQLite via `better-sqlite3` (WAL mode)              |
| Validation | zod (request bodies, params and env config)         |
| Testing    | Vitest, Supertest                                   |
| Tooling    | ESLint (type-checked), Prettier, Husky + commitlint |

No other runtime dependencies: IDs come from `crypto.randomUUID()`, and the email service is a mock.

## Getting started

**Prerequisites:** Node.js 22.12 or later, npm.

```bash
npm install
cp .env.example .env     # local configuration (optional, see Configuration)
npm test                 # run the test suite
npm run dev              # start the API on http://localhost:3000 (reloads on change)
```

On startup the server:

1. Opens `data/quiz.db` (created if missing) and applies any pending migrations.
2. Seeds the demo users and quizzes if they are missing (idempotent, see [Seed data](#seed-data)).
3. Starts the HTTP server and the notification worker.

**Enabling admin endpoints.** Creating quizzes requires an admin API key. Without one, the server
still starts, but `POST /quizzes` responds `403`. Set `ADMIN_API_KEY` in `.env` to a key of at
least 32 characters, or pass it for a single run:

```dotenv
# .env
ADMIN_API_KEY=<your-admin-api-key-at-least-32-characters>
```

```bash
# bash / Git Bash
ADMIN_API_KEY=<your-admin-api-key> npm run dev
```

```powershell
# PowerShell
$env:ADMIN_API_KEY = "<your-admin-api-key>"
npm run dev
```

**Production build:**

```bash
npm run build            # compile to dist/
npm start                # run dist/server.js
```

The database file lives in `data/` and is git-ignored. Delete it to start from a clean, freshly
seeded database.

## Configuration

All settings come from environment variables and are validated at startup; an invalid value stops
the server with a clear error.

`npm run dev`, `npm start` and `npm run seed` load a `.env` file from the project root if one
exists (Node's `--env-file-if-exists`); variables already set in the shell take precedence. Copy
`.env.example`, which documents every variable, to `.env`. `.env` is git-ignored and must never
be committed.

| Variable                        | Default        | Description                                                                         |
| ------------------------------- | -------------- | ----------------------------------------------------------------------------------- |
| `PORT`                          | `3000`         | HTTP port                                                                           |
| `DATABASE_PATH`                 | `data/quiz.db` | SQLite database file                                                                |
| `ADMIN_API_KEY`                 | _(unset)_      | Bearer key for admin endpoints, min 32 characters. Unset = admin endpoints disabled |
| `NOTIFICATION_POLL_INTERVAL_MS` | `2000`         | How often the notification worker checks for due notifications                      |
| `MOCK_EMAIL_FAILURE_RATE`       | `0`            | 0–1 share of mock email sends that fail, to demonstrate retries                     |

## Scripts

| Script                                    | What it does                                         |
| ----------------------------------------- | ---------------------------------------------------- |
| `npm run dev`                             | Start the server with reload on change (`tsx watch`) |
| `npm run build`                           | Compile to `dist/`                                   |
| `npm start`                               | Run the compiled server                              |
| `npm run seed`                            | Insert missing seed users and quizzes                |
| `npm test` / `npm run test:watch`         | Run tests once / in watch mode                       |
| `npm run typecheck`                       | Type-check without emitting                          |
| `npm run lint` / `npm run lint:fix`       | Lint / lint and fix                                  |
| `npm run format` / `npm run format:check` | Format / check formatting with Prettier              |

## API reference

All request and response bodies are JSON. IDs are UUIDs; timestamps are ISO 8601 UTC.

### Endpoints

| Method | Path                   | Auth  | Description                                                          | Success |
| ------ | ---------------------- | ----- | -------------------------------------------------------------------- | ------- |
| POST   | `/users`               |       | Create a user `{ name, email }`                                      | 201     |
| GET    | `/users/:id`           |       | Get a user                                                           | 200     |
| GET    | `/users/:id/attempts`  |       | Attempt history, newest first                                        | 200     |
| GET    | `/users/:id/stats`     |       | Aggregate statistics                                                 | 200     |
| GET    | `/quizzes`             |       | List quizzes (summaries with `questionCount`)                        | 200     |
| GET    | `/quizzes/:id`         |       | Quiz with questions and options, **without the answer key**          | 200     |
| POST   | `/quizzes`             | Admin | Create a quiz with questions, options, correct answers, explanations | 201     |
| POST   | `/attempts`            |       | Start an attempt `{ userId, quizId }`; returns the quiz to take      | 201     |
| POST   | `/attempts/:id/submit` |       | Submit answers and get results                                       | 200     |
| GET    | `/attempts/:id`        |       | In progress: status only. Completed: full results                    | 200     |

### Admin authentication

Admin endpoints require `Authorization: Bearer <ADMIN_API_KEY>`.

| Situation                                | Response                                        |
| ---------------------------------------- | ----------------------------------------------- |
| Missing, wrong or non-Bearer credentials | `401 UNAUTHORIZED` + `WWW-Authenticate: Bearer` |
| Server has no `ADMIN_API_KEY` configured | `403 FORBIDDEN` (admin endpoints disabled)      |

Browsing quizzes is public. User endpoints have no authentication (out of scope); `userId` is
passed in requests.

### Errors

Every error uses the same shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "email", "message": "Invalid email address" }]
  }
}
```

| Status | Code                | When                                                                      |
| ------ | ------------------- | ------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`  | Invalid body or params, malformed JSON, answers that don't match the quiz |
| 401    | `UNAUTHORIZED`      | Admin key missing or wrong                                                |
| 403    | `FORBIDDEN`         | Admin endpoints disabled                                                  |
| 404    | `NOT_FOUND`         | Unknown user, quiz, attempt or route                                      |
| 409    | `CONFLICT`          | Duplicate email (case-insensitive), attempt already submitted             |
| 413    | `PAYLOAD_TOO_LARGE` | Body over 100 KB                                                          |
| 500    | `INTERNAL_ERROR`    | Unexpected error (details are logged, never returned)                     |

### Example flow

Using the seeded user Ada and the "LLM Fundamentals" quiz:

```bash
BASE=http://localhost:3000
USER=11111111-1111-4111-8111-111111111111
QUIZ=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa

# 1. Browse quizzes and view one (no correct answers are included)
curl $BASE/quizzes
curl $BASE/quizzes/$QUIZ

# 2. Start an attempt: returns { attemptId, status: "in_progress", quiz: {...} }
curl -X POST $BASE/attempts -H 'Content-Type: application/json' \
  -d "{\"userId\":\"$USER\",\"quizId\":\"$QUIZ\"}"

# 3. Submit answers, using question and option ids from the quiz
curl -X POST $BASE/attempts/<attemptId>/submit -H 'Content-Type: application/json' \
  -d '{"answers":[{"questionId":"<q1>","optionId":"<option>"},{"questionId":"<q2>","optionId":null}]}'

# 4. Progress
curl $BASE/attempts/<attemptId>
curl $BASE/users/$USER/attempts
curl $BASE/users/$USER/stats

# 5. Create a quiz (admin)
curl -X POST $BASE/quizzes -H "Authorization: Bearer $ADMIN_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Prompting","questions":[{"text":"…","explanation":"…","options":[{"text":"A","isCorrect":true},{"text":"B","isCorrect":false}]}]}'
```

**Submission rules.** All answers arrive in one call. `optionId: null` marks a skipped question;
questions left out entirely are also counted as wrong. The submission is rejected with `400`, and
nothing is saved, if it references a question from another quiz, answers a question twice, or picks
an option that belongs to a different question. A second submit of the same attempt returns `409`.

**Results** (submit response, and `GET /attempts/:id` once completed):

```json
{
  "attemptId": "…",
  "userId": "…",
  "quizId": "…",
  "quizTitle": "LLM Fundamentals",
  "status": "completed",
  "startedAt": "…",
  "completedAt": "…",
  "score": { "correct": 3, "total": 5, "percent": 60 },
  "performanceMessage": "Good effort! Review the explanations to strengthen the weaker areas.",
  "results": [
    {
      "questionId": "…",
      "questionText": "…",
      "selectedOptionId": "…",
      "correctOptionId": "…",
      "isCorrect": true,
      "explanation": "…"
    }
  ]
}
```

**Stats** (`GET /users/:id/stats`): `totalAttempts`, `completedAttempts`, `averageScore` and
`bestScore` (completed attempts only; `null` when there are none) and `quizzesTaken` (distinct
quizzes with a completed attempt).

**Quiz creation rules** (`POST /quizzes`): title required; 1–100 questions; each question needs
text, an explanation and 2–10 options with **exactly one** correct option. Array order is display
order. Quizzes are immutable once created.

### Postman collection

[`postman/quiz-app.postman_collection.json`](postman/quiz-app.postman_collection.json) covers
every endpoint plus common error cases (409 resubmit, 401 without admin key, 404, 400).

1. In Postman: **Import** → select the file.
2. Set the collection variable `adminApiKey` to your `ADMIN_API_KEY` (only needed for
   "Create quiz"). `baseUrl`, `userId` and `quizId` default to the local server and seed data.
3. Run requests in folder order, or run the whole collection with the Collection Runner.
   "Start attempt" saves `attemptId` and builds a sample `answers` array for "Submit attempt".

Each request has test scripts that check the status code and key response properties, including
that no answer key appears before submission.

## Seed data

Seeded automatically on startup (and by `npm run seed`). Fixed IDs make the data easy to use in
requests and make seeding idempotent.

| Quiz                     | ID                                     | Questions                                                                          |
| ------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------- |
| LLM Fundamentals         | `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa` | 6: tokens, context window, temperature, hallucinations, embeddings, system prompts |
| Building AI Applications | `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb` | 6: RAG, chunking, tool use, prompt injection, evaluation, fine-tuning vs RAG       |

| User         | Email               | ID                                     |
| ------------ | ------------------- | -------------------------------------- |
| Ada Lovelace | `ada@example.com`   | `11111111-1111-4111-8111-111111111111` |
| Alan Turing  | `alan@example.com`  | `22222222-2222-4222-8222-222222222222` |
| Grace Hopper | `grace@example.com` | `33333333-3333-4333-8333-333333333333` |

## Scoring and performance messages

Scoring (`src/modules/attempts/scoring.ts`) is a pure function: the total is always the number of
questions in the quiz, skipped and omitted questions count as wrong, and the percentage is rounded
to 2 decimals (2 of 3 → 66.67).

| Score      | Message                                                                |
| ---------- | ---------------------------------------------------------------------- |
| ≥ 90       | Excellent! You've mastered these concepts.                             |
| 70 – 89.99 | Great job! You have a solid understanding, with a few areas to polish. |
| 50 – 69.99 | Good effort! Review the explanations to strengthen the weaker areas.   |
| < 50       | Keep learning! Revisit the material and try again.                     |

## Asynchronous notifications

Completing a quiz sends a (mocked) email with the user's name and email, quiz title, score
(correct/total), percentage, performance message and completion timestamp.

**Approach: transactional outbox + in-process polling worker.**

```
POST /attempts/:id/submit
  └─ one transaction: answers + attempt result + notifications row (pending, payload snapshot)
  └─ commit → respond 200 with results     ← no email code runs in the request
  └─ worker.wake()                         ← best-effort nudge; failures are only logged

NotificationWorker (same process)
  every 2s, or right away when woken:
    find rows: status = 'pending' AND next_attempt_at <= now (batch of 10)
    send each via EmailService (5s timeout) → mark sent / schedule retry / mark failed
```

**Status transitions**

```
pending ──send ok─────────────────────────► sent     (sent_at set)
pending ──fails, retries left─────────────► pending  (retry_count+1, last_error, next_attempt_at = now + backoff)
pending ──fails, 3 retries used───────────► failed   (final, last_error kept)
```

**Retry policy:** up to 3 retries after the first send, exponential backoff 2s → 4s → 8s, capped
at 3 minutes.

**Why this approach**

- **Submission can never fail because of email.** The request only writes a row; sending happens
  later in the worker, and every failure is caught and recorded on that row.
- **No lost notifications.** The outbox row commits atomically with the results, so a completed
  attempt always has its notification, even if the process crashes right after the response.
  Pending rows are picked up again after a restart.
- **Status is tracked** in the `notifications` table (`status`, `retry_count`, `last_error`,
  `sent_at`) and every transition is logged.
- **No extra infrastructure.** A fire-and-forget promise or in-memory queue loses jobs on restart
  and has nowhere durable to keep status; Redis/BullMQ would work but adds a service for a mocked
  email. The outbox gives the same guarantees with the existing database.

**Trade-off:** delivery is at-least-once. A crash after sending but before recording `sent` re-sends
the email on restart; the notification ID is passed as an idempotency key so a real provider could
drop the duplicate.

Set `MOCK_EMAIL_FAILURE_RATE=0.5` to watch retries and failures in the logs.

## Data model

All IDs are UUID v4 strings, timestamps are ISO 8601 UTC strings and booleans are `0`/`1`.
Every table is `STRICT`, and foreign keys are enforced.

| Table             | Purpose                                                                                                                                                                                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`           | Quiz takers. Email is unique (case-insensitive).                                                                                                                                                                                                                  |
| `quizzes`         | Quiz metadata. Quizzes and their questions and options are immutable once created.                                                                                                                                                                                |
| `questions`       | Ordered by `position` (unique per quiz). Each has an `explanation`.                                                                                                                                                                                               |
| `options`         | Ordered by `position`. `is_correct` is the answer key; a partial unique index allows at most one correct option per question.                                                                                                                                     |
| `attempts`        | One row per attempt, so retakes are allowed. Moves from `in_progress` to `completed`; the score snapshot columns are set if and only if the attempt is completed.                                                                                                 |
| `attempt_answers` | One row per quiz question for each submitted attempt. `selected_option_id = NULL` means the user skipped the question, which counts as wrong. Composite foreign keys guarantee the question belongs to the attempt's quiz and the option belongs to the question. |
| `notifications`   | Transactional outbox for result emails: `pending`, then `sent` or `failed`, with `retry_count`, `last_error`, `next_attempt_at` and a JSON payload snapshot.                                                                                                      |

Migrations are an append-only list in `src/db/migrations.ts`, and `PRAGMA user_version` tracks
the current version. Never edit a migration that has shipped; add a new one instead.

## Project structure

Feature modules, each split into routes (HTTP + validation), service (business rules and
transactions) and repository (SQL only).

```
src/
├── server.ts                  entry point: config, DB, seed, HTTP server, worker, graceful shutdown
├── app.ts                     createApp(deps): builds the Express app without listening (testable)
├── config.ts                  environment variables, validated with zod
├── db/
│   ├── connection.ts          openDatabase(): pragmas (foreign keys, WAL, busy timeout) + migrate()
│   ├── migrations.ts          versioned schema migrations
│   ├── seed.ts                seed users and quizzes, seedDatabase()
│   └── run-seed.ts            `npm run seed` entry point
├── modules/
│   ├── users/                 create/get users, attempt history, stats
│   ├── quizzes/               browse (public view without answer key), create (admin)
│   ├── attempts/              start, submit, results
│   │   ├── scoring.ts         pure scoring function
│   │   └── performance.ts     pure performance-message function
│   └── notifications/
│       ├── backoff.ts         retry policy and exponential backoff (pure)
│       ├── email.service.ts   EmailService interface + MockEmailService
│       ├── notification.payload.ts   payload schema and email rendering
│       ├── notifications.repository.ts   outbox data access
│       └── notification.worker.ts        polling worker: runOnce/start/wake/stop
└── shared/
    ├── errors.ts              AppError and HTTP error classes
    ├── validation.ts          parse() helper for zod schemas
    ├── logger.ts              console logger wrapper
    ├── clock.ts, ids.ts       injectable time source, UUID generation
    └── middleware/            error handler, requireAdmin
tests/
├── unit/                      scoring, performance, config, schema, seed, backoff, notification worker
├── integration/               HTTP API tests (Supertest, in-memory DB)
└── helpers/                   test app factory, fixtures, fake clock and email service
data/                          SQLite database file (git-ignored)
postman/                       Postman collection for the API
.env.example                   documented configuration template (committed)
.env                           local configuration, loaded by npm scripts (git-ignored)
```

## Testing

```bash
npm test
```

Tests run against isolated in-memory databases; time and the email service are injected fakes, so
the async tests are deterministic (no sleeps).

| Area                 | File                                                      | Covers                                                                                                                           |
| -------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Scoring              | `tests/unit/scoring.test.ts`                              | full/zero/partial scores, skipped and omitted questions, rounding, ordering                                                      |
| Performance messages | `tests/unit/performance.test.ts`                          | every band boundary, full 0–100 coverage, out-of-range input                                                                     |
| Async workflow       | `tests/unit/notifications/*.test.ts`                      | outbox row on submit, send/retry/fail transitions, backoff, timeouts, failure isolation, submit succeeds when the notifier fails |
| Schema               | `tests/unit/db/schema.test.ts`                            | constraints: one correct option, composite FKs, status/result consistency                                                        |
| Seed and config      | `tests/unit/db/seed.test.ts`, `tests/unit/config.test.ts` | seed validity and idempotency, `ADMIN_API_KEY` validation                                                                        |
| API                  | `tests/integration/*.test.ts`                             | answer key never leaks, submission and validation, 409 on resubmit, retakes, progress, admin auth                                |

## Design decisions and trade-offs

- **The answer key never leaks.** Public quiz queries never select `options.is_correct` or
  explanations, and the public response types have no such fields. Only a completed attempt's
  results include correct answers. Integration tests scan responses for answer-key fields.
- **Submission is atomic.** Validation, scoring, answers, the result snapshot and the outbox row
  are one `IMMEDIATE` transaction; any error rolls everything back and the attempt stays in
  progress. A guarded `UPDATE … WHERE status = 'in_progress'` makes double-submits impossible.
- **Results are snapshots.** Scores and messages are stored on the attempt, so history and stats
  never recompute, and quizzes are immutable so past results stay consistent.
- **Admin auth is a server-side API key**, compared in constant time. A `role` column with an
  `X-User-Id` header would be trivially spoofable without real user authentication. When real auth
  is added, `requireAdmin` becomes a role check and routes don't change.
- **Known limitations:** user endpoints are unauthenticated; the notification worker assumes a
  single process (multiple instances would need row claiming/leases); the email service is mocked.

## Conventions

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/). A Husky
`commit-msg` hook checks them with commitlint. Code style is enforced by Prettier and type-checked
ESLint.
