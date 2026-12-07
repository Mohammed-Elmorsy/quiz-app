import { describe, expect, it } from 'vitest';
import {
  PERFORMANCE_MESSAGES,
  performanceMessage,
} from '../../src/modules/attempts/performance.js';

const { excellent, good, fair, needsWork } = PERFORMANCE_MESSAGES;

describe('performanceMessage', () => {
  it('uses four distinct messages', () => {
    expect(new Set([excellent, good, fair, needsWork]).size).toBe(4);
  });

  it.each([
    [100, excellent],
    [90, excellent],
    [89.99, good],
    [70, good],
    [69.99, fair],
    [50, fair],
    [49.99, needsWork],
    [0, needsWork],
  ])('maps a score of %d%% to the right band', (percent, expected) => {
    expect(performanceMessage(percent)).toBe(expected);
  });

  it('returns a message for every score from 0 to 100 in 0.01 steps', () => {
    for (let hundredths = 0; hundredths <= 10_000; hundredths++) {
      expect(Object.values(PERFORMANCE_MESSAGES)).toContain(performanceMessage(hundredths / 100));
    }
  });

  it.each([-0.01, 100.01, Number.NaN])('rejects an out-of-range score (%d)', (percent) => {
    expect(() => performanceMessage(percent)).toThrow(RangeError);
  });
});
