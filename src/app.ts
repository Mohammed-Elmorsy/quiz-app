import express, { type Express } from 'express';
import type { Db } from './db/connection.js';
import { createAttemptsRepository } from './modules/attempts/attempts.repository.js';
import { attemptsRouter } from './modules/attempts/attempts.routes.js';
import { createAttemptsService } from './modules/attempts/attempts.service.js';
import { noopNotifier, type Notifier } from './modules/notifications/notification.worker.js';
import { createNotificationsRepository } from './modules/notifications/notifications.repository.js';
import { createQuizzesRepository } from './modules/quizzes/quizzes.repository.js';
import { quizzesRouter } from './modules/quizzes/quizzes.routes.js';
import { createQuizzesService } from './modules/quizzes/quizzes.service.js';
import { createUsersRepository } from './modules/users/users.repository.js';
import { usersRouter } from './modules/users/users.routes.js';
import { createUsersService } from './modules/users/users.service.js';
import { systemClock, type Clock } from './shared/clock.js';
import { consoleLogger, type Logger } from './shared/logger.js';
import { errorHandler, notFoundHandler } from './shared/middleware/error-handler.js';

export interface AppDeps {
  db: Db;
  clock?: Clock;
  logger?: Logger;
  /** Nudged after each submission; defaults to a no-op (the worker polls anyway). */
  notifier?: Notifier;
  /** Enables admin-only endpoints. When undefined they respond 403 (disabled). */
  adminApiKey?: string;
}

/** Builds the Express app without listening, so tests can drive it with supertest. */
export function createApp({
  db,
  clock = systemClock,
  logger = consoleLogger,
  notifier = noopNotifier,
  adminApiKey,
}: AppDeps): Express {
  const users = createUsersRepository(db);
  const quizzes = createQuizzesRepository(db);
  const attempts = createAttemptsRepository(db);
  const notifications = createNotificationsRepository(db);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.use('/users', usersRouter(createUsersService(users, clock)));
  app.use('/quizzes', quizzesRouter(createQuizzesService(quizzes, clock), adminApiKey));
  app.use(
    '/attempts',
    attemptsRouter(
      createAttemptsService({
        db,
        attempts,
        quizzes,
        users,
        notifications,
        notifier,
        clock,
        logger,
      }),
    ),
  );

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
