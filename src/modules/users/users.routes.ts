import { Router } from 'express';
import { idParams, parse } from '../../shared/validation.js';
import { createUserBody } from './users.schemas.js';
import type { UsersService } from './users.service.js';

export function usersRouter(service: UsersService): Router {
  const router = Router();

  router.post('/', (req, res) => {
    const input = parse(createUserBody, req.body);
    res.status(201).json(service.create(input));
  });

  router.get('/:id', (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(service.getUser(id));
  });

  router.get('/:id/attempts', (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(service.listAttempts(id));
  });

  router.get('/:id/stats', (req, res) => {
    const { id } = parse(idParams, req.params);
    res.json(service.stats(id));
  });

  return router;
}
