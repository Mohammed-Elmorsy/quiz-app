export const PERFORMANCE_MESSAGES = {
  excellent: "Excellent! You've mastered these concepts.",
  good: 'Great job! You have a solid understanding, with a few areas to polish.',
  fair: 'Good effort! Review the explanations to strengthen the weaker areas.',
  needsWork: 'Keep learning! Revisit the material and try again.',
} as const;

export type PerformanceMessage = (typeof PERFORMANCE_MESSAGES)[keyof typeof PERFORMANCE_MESSAGES];

/** Maps a score percentage (0–100) to its band: ≥90, ≥70, ≥50, below 50. */
export function performanceMessage(scorePercent: number): PerformanceMessage {
  if (!(scorePercent >= 0 && scorePercent <= 100)) {
    throw new RangeError(`Score must be between 0 and 100, got ${String(scorePercent)}`);
  }
  if (scorePercent >= 90) return PERFORMANCE_MESSAGES.excellent;
  if (scorePercent >= 70) return PERFORMANCE_MESSAGES.good;
  if (scorePercent >= 50) return PERFORMANCE_MESSAGES.fair;
  return PERFORMANCE_MESSAGES.needsWork;
}
