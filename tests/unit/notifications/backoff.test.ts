import { describe, expect, it } from 'vitest';
import {
  RETRY_POLICY,
  backoffDelayMs,
  nextAttemptAt,
} from '../../../src/modules/notifications/backoff.js';

describe('retry policy', () => {
  it('allows 3 retries, starting at 2s, capped at 3 minutes', () => {
    expect(RETRY_POLICY).toEqual({ maxRetries: 3, baseDelayMs: 2_000, maxDelayMs: 180_000 });
  });
});

describe('backoffDelayMs (retry number, 1-based)', () => {
  it.each([
    [1, 2_000],
    [2, 4_000],
    [3, 8_000],
  ])('retry %i waits %i ms', (retry, expected) => {
    expect(backoffDelayMs(retry)).toBe(expected);
  });

  it('never exceeds the cap', () => {
    expect(backoffDelayMs(20)).toBe(180_000);
  });

  it('rejects a retry number below 1', () => {
    expect(() => backoffDelayMs(0)).toThrow(RangeError);
  });
});

describe('nextAttemptAt', () => {
  it('adds the backoff delay to now', () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    expect(nextAttemptAt(2, now).toISOString()).toBe('2026-01-01T00:00:04.000Z');
  });
});
