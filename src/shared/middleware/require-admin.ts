import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors.js';

// Hashing both sides gives equal-length buffers, as timingSafeEqual requires,
// without leaking the key's length through timing.
const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * Guards admin-only routes with a server-side API key sent as `Authorization: Bearer <key>`.
 * With no key configured, admin routes are disabled (403) rather than open.
 */
export function requireAdmin(adminApiKey: string | undefined): RequestHandler {
  const expected = adminApiKey === undefined ? undefined : sha256(adminApiKey);

  return (req, res, next) => {
    if (!expected) {
      next(new ForbiddenError('Admin endpoints are disabled: ADMIN_API_KEY is not configured'));
      return;
    }

    const token = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1];
    if (token === undefined || !timingSafeEqual(sha256(token), expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      next(new UnauthorizedError('A valid admin API key is required'));
      return;
    }

    next();
  };
}
