import { describe, expect, it } from 'vitest';
import {
  scoreAttempt,
  type ScorableQuestion,
  type SubmittedAnswer,
} from '../../src/modules/attempts/scoring.js';

// Five questions in quiz order; the correct option of q1 is c1, etc.
const questions: ScorableQuestion[] = [1, 2, 3, 4, 5].map((n) => ({
  id: `q${String(n)}`,
  correctOptionId: `c${String(n)}`,
}));

const answer = (n: number, optionId: string | null): SubmittedAnswer => ({
  questionId: `q${String(n)}`,
  optionId,
});

describe('scoreAttempt', () => {
  it('gives full marks when every answer is correct', () => {
    const result = scoreAttempt(
      questions,
      [1, 2, 3, 4, 5].map((n) => answer(n, `c${String(n)}`)),
    );
    expect(result).toMatchObject({ correctCount: 5, totalQuestions: 5, scorePercent: 100 });
  });

  it('gives zero when every answer is wrong', () => {
    const result = scoreAttempt(
      questions,
      [1, 2, 3, 4, 5].map((n) => answer(n, 'wrong')),
    );
    expect(result).toMatchObject({ correctCount: 0, totalQuestions: 5, scorePercent: 0 });
  });

  it('scores a mix of right and wrong answers', () => {
    const result = scoreAttempt(questions, [
      answer(1, 'c1'),
      answer(2, 'c2'),
      answer(3, 'c3'),
      answer(4, 'wrong'),
      answer(5, 'wrong'),
    ]);
    expect(result).toMatchObject({ correctCount: 3, totalQuestions: 5, scorePercent: 60 });
  });

  it('counts a skipped question (no option chosen) as wrong', () => {
    const result = scoreAttempt(questions, [
      answer(1, 'c1'),
      answer(2, null),
      answer(3, 'c3'),
      answer(4, 'c4'),
      answer(5, 'c5'),
    ]);
    expect(result.correctCount).toBe(4);
    expect(result.results[1]).toEqual({
      questionId: 'q2',
      selectedOptionId: null,
      correctOptionId: 'c2',
      isCorrect: false,
    });
  });

  it('counts questions missing from the submission as wrong and keeps total = quiz size', () => {
    const result = scoreAttempt(questions, [answer(1, 'c1')]);
    expect(result).toMatchObject({ correctCount: 1, totalQuestions: 5, scorePercent: 20 });
    expect(result.results.filter((r) => r.selectedOptionId === null)).toHaveLength(4);
  });

  it('scores an empty submission as zero', () => {
    const result = scoreAttempt(questions, []);
    expect(result).toMatchObject({ correctCount: 0, totalQuestions: 5, scorePercent: 0 });
  });

  it('rounds the percentage to 2 decimals', () => {
    const three = questions.slice(0, 3);
    expect(scoreAttempt(three, [answer(1, 'c1'), answer(2, 'c2')]).scorePercent).toBe(66.67);
    expect(scoreAttempt(three, [answer(1, 'c1')]).scorePercent).toBe(33.33);
  });

  it('returns the per-question breakdown in quiz order, regardless of answer order', () => {
    const result = scoreAttempt(questions, [answer(5, 'c5'), answer(3, 'wrong'), answer(1, 'c1')]);
    expect(result.results.map((r) => r.questionId)).toEqual(['q1', 'q2', 'q3', 'q4', 'q5']);
    expect(result.results.map((r) => r.isCorrect)).toEqual([true, false, false, false, true]);
  });

  it('rejects an answer for a question that is not in the quiz', () => {
    expect(() => scoreAttempt(questions, [answer(99, 'c1')])).toThrow();
  });

  it('rejects two answers for the same question', () => {
    expect(() => scoreAttempt(questions, [answer(1, 'c1'), answer(1, 'wrong')])).toThrow();
  });

  it('rejects a quiz with no questions', () => {
    expect(() => scoreAttempt([], [])).toThrow();
  });
});
