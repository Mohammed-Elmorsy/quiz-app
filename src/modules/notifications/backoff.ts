export interface RetryPolicy {
  /** Retries after the initial send; total sends = maxRetries + 1. */
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const RETRY_POLICY: RetryPolicy = { maxRetries: 3, baseDelayMs: 2_000, maxDelayMs: 180_000 };

/** Exponential backoff before retry number `retry` (1-based): base × 2^(retry-1), capped. */
export function backoffDelayMs(retry: number, policy: RetryPolicy = RETRY_POLICY): number {
  if (!Number.isInteger(retry) || retry < 1) {
    throw new RangeError(`Retry number must be an integer >= 1, got ${String(retry)}`);
  }
  return Math.min(policy.baseDelayMs * 2 ** (retry - 1), policy.maxDelayMs);
}

export function nextAttemptAt(retry: number, now: Date, policy: RetryPolicy = RETRY_POLICY): Date {
  return new Date(now.getTime() + backoffDelayMs(retry, policy));
}
