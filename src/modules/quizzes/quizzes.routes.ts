import { Router } from 'express';
import { requireAdmin } from '../../shared/middleware/require-admin.js';
import { idParams, parse } from '../../shared/validation.js';
import { createQuizBody } from './quizzes.schemas.js';
import type { QuizzesService } from './quizzes.service.js';

/** Browsing is public; quiz management (create) is admin-only. */
export function quizzesRouter(service: QuizzesService, adminApiKey: string | undefined): Router {
  const router = Router();
  const adminOnly = requireAdmin(adminApiKey);

  router.get('/', (_req, res) => {
    res.json(service.list());
  });

  router.get('/:id', (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(service.getPublicQuiz(id));
  });

  router.post('/', adminOnly, (req, res) => {
    const input = parse(createQuizBody, req.body);
    res.status(201).json(service.create(input));
  });

  return router;
}
