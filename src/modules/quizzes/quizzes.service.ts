import type { Clock } from '../../shared/clock.js';
import { NotFoundError } from '../../shared/errors.js';
import { newId } from '../../shared/ids.js';
import type { QuizzesRepository } from './quizzes.repository.js';
import type { CreateQuizInput, PublicQuiz, QuizSummary } from './quizzes.schemas.js';

export type QuizzesService = ReturnType<typeof createQuizzesService>;

export function createQuizzesService(repo: QuizzesRepository, clock: Clock) {
  const getPublicQuiz = (id: string): PublicQuiz => {
    const quiz = repo.findPublicQuiz(id);
    if (!quiz) throw new NotFoundError(`Quiz ${id} not found`);
    return quiz;
  };

  return {
    list(): QuizSummary[] {
      return repo.listSummaries();
    },

    getPublicQuiz,

    /** Quizzes are immutable once created. Returns the public view (no answer key). */
    create(input: CreateQuizInput): PublicQuiz {
      const id = newId();
      repo.insert({
        id,
        title: input.title,
        description: input.description ?? null,
        createdAt: clock.now().toISOString(),
        questions: input.questions.map((q) => ({
          id: newId(),
          text: q.text,
          explanation: q.explanation,
          options: q.options.map((o) => ({ id: newId(), text: o.text, isCorrect: o.isCorrect })),
        })),
      });
      return getPublicQuiz(id);
    },
  };
}
