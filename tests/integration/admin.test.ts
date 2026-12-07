import { describe, expect, it } from 'vitest';
import { ADMIN_AUTH, createQuiz, createTestApp, quizInput } from '../helpers/test-app.js';

describe('quiz management is admin-only', () => {
  it.each([
    ['no Authorization header', undefined],
    ['a wrong key', 'Bearer not-the-admin-key-0123456789abcdef0123'],
    ['a non-Bearer scheme', 'Basic dXNlcjpwYXNz'],
  ])('POST /quizzes with %s returns 401 and creates nothing', async (_label, authorization) => {
    const { api } = createTestApp();
    const req = api().post('/quizzes');
    if (authorization) req.set('Authorization', authorization);

    const res = await req.send(quizInput()).expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.headers['www-authenticate']).toBe('Bearer');

    const list = await api().get('/quizzes').expect(200);
    expect(list.body).toEqual([]);
  });

  it('POST /quizzes with the admin key returns 201', async () => {
    const { api } = createTestApp();
    await api().post('/quizzes').set(ADMIN_AUTH).send(quizInput()).expect(201);
  });

  it('browsing quizzes stays public', async () => {
    const { api } = createTestApp();
    const quiz = await createQuiz(api);

    await api().get('/quizzes').expect(200);
    await api().get(`/quizzes/${quiz.id}`).expect(200);
  });

  it('when no admin key is configured, admin endpoints are disabled (403) even with a key', async () => {
    const { api } = createTestApp({ adminApiKey: undefined });

    const res = await api().post('/quizzes').set(ADMIN_AUTH).send(quizInput()).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');

    const list = await api().get('/quizzes').expect(200);
    expect(list.body).toEqual([]);
  });
});
