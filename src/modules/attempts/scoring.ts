/** A quiz question as scoring needs it: only its id and its answer key. */
export interface ScorableQuestion {
  id: string;
  correctOptionId: string;
}

/** `optionId: null` means the question was explicitly skipped. */
export interface SubmittedAnswer {
  questionId: string;
  optionId: string | null;
}

export interface QuestionResult {
  questionId: string;
  selectedOptionId: string | null;
  correctOptionId: string;
  isCorrect: boolean;
}

export interface ScoreResult {
  correctCount: number;
  totalQuestions: number;
  /** 0–100, rounded to 2 decimals. */
  scorePercent: number;
  /** One entry per quiz question, in quiz order. */
  results: QuestionResult[];
}

/**
 * Scores a submission against a quiz's questions (given in quiz order).
 * Skipped and omitted questions count as wrong; the total is always the quiz size.
 * Expects input already validated by the caller: unknown or duplicate question ids throw.
 */
export function scoreAttempt(
  questions: readonly ScorableQuestion[],
  answers: readonly SubmittedAnswer[],
): ScoreResult {
  if (questions.length === 0) {
    throw new Error('Cannot score a quiz with no questions');
  }

  const quizQuestionIds = new Set(questions.map((q) => q.id));
  const selected = new Map<string, string | null>();
  for (const { questionId, optionId } of answers) {
    if (!quizQuestionIds.has(questionId)) {
      throw new Error(`Question ${questionId} is not part of this quiz`);
    }
    if (selected.has(questionId)) {
      throw new Error(`Question ${questionId} was answered more than once`);
    }
    selected.set(questionId, optionId);
  }

  const results = questions.map((q): QuestionResult => {
    const selectedOptionId = selected.get(q.id) ?? null;
    return {
      questionId: q.id,
      selectedOptionId,
      correctOptionId: q.correctOptionId,
      isCorrect: selectedOptionId === q.correctOptionId,
    };
  });

  const correctCount = results.filter((r) => r.isCorrect).length;
  const totalQuestions = questions.length;

  return {
    correctCount,
    totalQuestions,
    scorePercent: Math.round((correctCount / totalQuestions) * 10_000) / 100,
    results,
  };
}
