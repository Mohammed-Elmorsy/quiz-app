import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { MockEmailService } from './modules/notifications/email.service.js';
import { createNotificationWorker } from './modules/notifications/notification.worker.js';
import { createNotificationsRepository } from './modules/notifications/notifications.repository.js';
import { systemClock } from './shared/clock.js';
import { consoleLogger as logger } from './shared/logger.js';

const config = loadConfig();
const db = openDatabase(config.DATABASE_PATH);
// Idempotent: only inserts seed users/quizzes that are missing.
logger.info('Seed data checked', seedDatabase(db));

const worker = createNotificationWorker({
  repository: createNotificationsRepository(db),
  emailService: new MockEmailService({ logger, failureRate: config.MOCK_EMAIL_FAILURE_RATE }),
  clock: systemClock,
  logger,
  pollIntervalMs: config.NOTIFICATION_POLL_INTERVAL_MS,
});

if (config.ADMIN_API_KEY === undefined) {
  logger.warn('ADMIN_API_KEY is not set: admin endpoints (POST /quizzes) are disabled');
}
const app = createApp({ db, logger, notifier: worker, adminApiKey: config.ADMIN_API_KEY });

const server = app.listen(config.PORT, () => {
  logger.info(`Quiz API listening on http://localhost:${String(config.PORT)}`);
});
worker.start();

function shutdown(signal: string): void {
  logger.info(`${signal} received, shutting down`);
  server.close(() => {
    void worker.stop().finally(() => {
      db.close();
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
