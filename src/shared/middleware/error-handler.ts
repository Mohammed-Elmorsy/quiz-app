import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, NotFoundError, type ErrorCode } from '../errors.js';
import type { Logger } from '../logger.js';

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
};

/** Errors raised by express.json() (malformed JSON, body too large) carry a status and type. */
function isBodyParserError(err: unknown): err is { status: number; type: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    typeof err.type === 'string' &&
    'status' in err &&
    typeof err.status === 'number'
  );
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      });
      return;
    }

    if (isBodyParserError(err) && (err.status === 400 || err.status === 413)) {
      const code: ErrorCode = err.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR';
      const message = err.status === 413 ? 'Request body too large' : 'Malformed JSON body';
      res.status(err.status).json({ error: { code, message } });
      return;
    }

    // Unexpected: log the details, never send them to the client.
    logger.error('Unhandled error', { method: req.method, path: req.path, err });
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  };
}
