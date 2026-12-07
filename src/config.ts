import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z.string().min(1).default('data/quiz.db'),
  NOTIFICATION_POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(2_000),
  /** 0–1: share of mock email sends that fail, to demonstrate retries. */
  MOCK_EMAIL_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0),
  /** Bearer key for admin endpoints. Unset (or empty) = admin endpoints disabled. */
  ADMIN_API_KEY: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(32, 'must be at least 32 characters').optional(),
  ),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(result.error)}`);
  }
  return result.data;
}
