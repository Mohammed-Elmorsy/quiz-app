import { z } from 'zod';
import { ValidationError } from './errors.js';

/** Parses untrusted input, throwing a 400 ValidationError with per-field details on failure. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      'Request validation failed',
      result.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}

export const idParams = z.object({ id: z.uuid() });
