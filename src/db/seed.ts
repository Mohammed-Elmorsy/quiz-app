import { systemClock, type Clock } from '../shared/clock.js';
import { newId } from '../shared/ids.js';
import type { CreateQuizInput } from '../modules/quizzes/quizzes.schemas.js';
import { createQuizzesRepository } from '../modules/quizzes/quizzes.repository.js';
import { createUsersRepository } from '../modules/users/users.repository.js';
import type { Db } from './connection.js';

/** Fixed ids so demo requests can reference seed data; also what makes seeding idempotent. */
export const SEED_USERS = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Ada Lovelace', email: 'ada@example.com' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Alan Turing', email: 'alan@example.com' },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Grace Hopper', email: 'grace@example.com' },
] as const;

type SeedQuiz = CreateQuizInput & { id: string };

export const SEED_QUIZZES: readonly SeedQuiz[] = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    title: 'LLM Fundamentals',
    description: 'Core concepts behind large language models: tokens, context, sampling and more.',
    questions: [
      {
        text: 'In the context of large language models, what is a token?',
        explanation:
          'Models read and write text as tokens: chunks that may be whole words, parts of words, or characters. Limits and pricing are counted in tokens, not words.',
        options: [
          { text: 'Always exactly one whole word', isCorrect: false },
          {
            text: 'A chunk of text (word, sub-word or character) the model processes',
            isCorrect: true,
          },
          { text: 'A unit of GPU memory', isCorrect: false },
          { text: 'An API key used to authenticate requests', isCorrect: false },
        ],
      },
      {
        text: "What does a model's context window determine?",
        explanation:
          'The context window is the maximum number of tokens the model can consider in a single request, including both the input and the generated output.',
        options: [
          { text: 'The size of the dataset the model was trained on', isCorrect: false },
          { text: 'The number of parameters in the model', isCorrect: false },
          { text: 'How fast the model responds', isCorrect: false },
          {
            text: 'The maximum number of tokens the model can consider in one request',
            isCorrect: true,
          },
        ],
      },
      {
        text: 'What does increasing the sampling temperature typically do?',
        explanation:
          'Higher temperature flattens the probability distribution over next tokens, making output more varied and creative; lower temperature makes it more focused and deterministic.',
        options: [
          { text: 'Makes the output more random and diverse', isCorrect: true },
          { text: 'Extends the context window', isCorrect: false },
          { text: 'Makes answers more factually accurate', isCorrect: false },
          { text: 'Reduces the cost per request', isCorrect: false },
        ],
      },
      {
        text: 'What is a "hallucination" in LLM output?',
        explanation:
          'A hallucination is fluent, confident-sounding output that is factually wrong or fabricated, such as invented citations. Grounding (e.g. RAG) and verification reduce it.',
        options: [
          { text: 'A response that takes unusually long to generate', isCorrect: false },
          { text: 'Fluent output that is factually incorrect or fabricated', isCorrect: true },
          { text: 'The model refusing to answer', isCorrect: false },
          { text: 'A crash during model training', isCorrect: false },
        ],
      },
      {
        text: 'What are embeddings?',
        explanation:
          'Embeddings are numeric vectors that capture semantic meaning, so similar texts end up close together. They power semantic search, clustering and retrieval.',
        options: [
          { text: 'Compressed copies of the model weights', isCorrect: false },
          { text: 'Encrypted versions of user prompts', isCorrect: false },
          { text: 'Numeric vectors that represent the meaning of text', isCorrect: true },
          { text: 'Images embedded in a chat response', isCorrect: false },
        ],
      },
      {
        text: 'What is the main purpose of a system prompt?',
        explanation:
          'The system prompt sets instructions, role, tone and constraints that apply across the whole conversation, separate from individual user messages.',
        options: [
          { text: 'To store the user’s personal data between sessions', isCorrect: false },
          { text: 'To provide the model’s training data', isCorrect: false },
          { text: 'To configure billing for the API account', isCorrect: false },
          {
            text: 'To set instructions, role and constraints for the whole conversation',
            isCorrect: true,
          },
        ],
      },
    ],
  },
  {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    title: 'Building AI Applications',
    description:
      'Practical patterns for shipping AI features: RAG, tool use, safety and evaluation.',
    questions: [
      {
        text: 'What is the main benefit of Retrieval-Augmented Generation (RAG)?',
        explanation:
          'RAG retrieves relevant documents at query time and adds them to the prompt, grounding answers in up-to-date or private data without retraining the model.',
        options: [
          { text: 'It retrains the model on every request', isCorrect: false },
          {
            text: 'It grounds answers in relevant documents retrieved at query time',
            isCorrect: true,
          },
          { text: 'It increases the sampling temperature automatically', isCorrect: false },
          { text: 'It removes the need for a context window', isCorrect: false },
        ],
      },
      {
        text: 'Why are documents usually split into chunks before embedding them for RAG?',
        explanation:
          'Smaller, focused chunks produce more precise embeddings, improve retrieval relevance and let several relevant passages fit into the context window.',
        options: [
          { text: 'Embedding APIs only accept JSON', isCorrect: false },
          { text: 'Chunking encrypts the documents', isCorrect: false },
          {
            text: 'Focused chunks retrieve more precisely and fit better in the context window',
            isCorrect: true,
          },
          { text: 'It reduces the number of users who can query them', isCorrect: false },
        ],
      },
      {
        text: 'With tool use (function calling), who actually executes the tool?',
        explanation:
          'The model only proposes a tool call with arguments. Your application executes it and sends the result back to the model, so you control permissions and side effects.',
        options: [
          {
            text: 'The application runs the tool and returns the result to the model',
            isCorrect: true,
          },
          { text: 'The model executes the code on its own servers', isCorrect: false },
          { text: 'The vector database', isCorrect: false },
          { text: 'The end user, manually', isCorrect: false },
        ],
      },
      {
        text: 'What is prompt injection?',
        explanation:
          'Prompt injection is untrusted content (user input, web pages, documents) carrying instructions that try to override the application’s intended instructions. Treat such content as data, not commands.',
        options: [
          { text: 'A technique to speed up inference', isCorrect: false },
          { text: 'Storing prompts in a database', isCorrect: false },
          { text: 'A fine-tuning method', isCorrect: false },
          {
            text: 'Untrusted input containing instructions that try to override the app’s instructions',
            isCorrect: true,
          },
        ],
      },
      {
        text: 'What is the most reliable way to tell whether a prompt change improved quality?',
        explanation:
          'Run both versions against a representative evaluation set and compare metrics. Single examples, response length or the model’s own opinion are not reliable signals.',
        options: [
          { text: 'Try it on one example and see if it looks better', isCorrect: false },
          { text: 'Run it against an evaluation set and compare metrics', isCorrect: true },
          { text: 'Check whether responses got longer', isCorrect: false },
          { text: 'Ask the model whether the new prompt is better', isCorrect: false },
        ],
      },
      {
        text: 'When is fine-tuning usually a better choice than RAG?',
        explanation:
          'Fine-tuning shapes behavior: consistent style, format or a specialized task. For knowledge that changes often or must be cited, RAG is usually the better fit.',
        options: [
          { text: 'When the knowledge changes every day', isCorrect: false },
          { text: 'When answers must cite their source documents', isCorrect: false },
          {
            text: 'When you need a consistent style, format or specialized behavior',
            isCorrect: true,
          },
          { text: 'When you have no training examples at all', isCorrect: false },
        ],
      },
    ],
  },
];

/** Inserts any seed users and quizzes that are missing. Safe to run on every start. */
export function seedDatabase(
  db: Db,
  clock: Clock = systemClock,
): { users: number; quizzes: number } {
  const users = createUsersRepository(db);
  const quizzes = createQuizzesRepository(db);

  return db.transaction(() => {
    const now = clock.now().toISOString();
    let addedUsers = 0;
    let addedQuizzes = 0;

    for (const user of SEED_USERS) {
      if (!users.findById(user.id)) {
        users.insert({ ...user, createdAt: now });
        addedUsers += 1;
      }
    }

    for (const quiz of SEED_QUIZZES) {
      if (quizzes.exists(quiz.id)) continue;
      quizzes.insert({
        id: quiz.id,
        title: quiz.title,
        description: quiz.description ?? null,
        createdAt: now,
        questions: quiz.questions.map((q) => ({
          id: newId(),
          text: q.text,
          explanation: q.explanation,
          options: q.options.map((o) => ({ id: newId(), text: o.text, isCorrect: o.isCorrect })),
        })),
      });
      addedQuizzes += 1;
    }

    return { users: addedUsers, quizzes: addedQuizzes };
  })();
}
