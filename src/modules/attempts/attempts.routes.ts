import { Router } from 'express';
import { idParams, parse } from '../../shared/validation.js';
import { startAttemptBody, submitAttemptBody } from './attempts.schemas.js';
import type { AttemptsService } from './attempts.service.js';

export function attemptsRouter(service: AttemptsService): Router {
  const router = Router();

  router.post('/', (req, res) => {
    const { userId, quizId } = parse(startAttemptBody, req.body);
    res.status(201).json(service.start(userId, quizId));
  });

  router.get('/:id', (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(service.get(id));
  });

  router.post('/:id/submit', (req, res) => {
    const { id } = parse(idParams, req.params);
    const input = parse(submitAttemptBody, req.body);
    res.json(service.submit(id, input));
  });

  return router;
}
