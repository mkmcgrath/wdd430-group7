import { apiErrorSchema, passageDtoSchema, type PassageDTO } from '@keyclashr/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { PassageService } from '../passages/passageService.js';
import { createTestApp } from '../test/helpers.js';

const PASSAGE: PassageDTO = {
  id: '11111111-1111-4111-8111-111111111111',
  text: 'The quick brown fox jumps over the lazy dog.',
  source: 'KeyClashr team',
  difficulty: 'EASY',
  charCount: 44,
};

function appWith(pickRandom: PassageService['pickRandom']) {
  return createTestApp({ passageService: { pickRandom } });
}

describe('GET /api/v1/passages/random', () => {
  it('returns 200 with a PassageDTO and is never cached', async () => {
    const res = await request(appWith(() => Promise.resolve(PASSAGE))).get(
      '/api/v1/passages/random',
    );
    expect(res.status).toBe(200);
    expect(passageDtoSchema.parse(res.body)).toEqual(PASSAGE);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('needs no session (Public, §13.2)', async () => {
    const pick = vi.fn<PassageService['pickRandom']>(() => Promise.resolve(PASSAGE));
    const res = await request(appWith(pick)).get('/api/v1/passages/random');
    expect(res.status).toBe(200);
  });

  it('passes the parsed exclude and difficulty to the service', async () => {
    const pick = vi.fn<PassageService['pickRandom']>(() => Promise.resolve(PASSAGE));
    const exclude = '22222222-2222-4222-8222-222222222222';
    await request(appWith(pick))
      .get('/api/v1/passages/random')
      .query({ exclude, difficulty: 'HARD' });
    expect(pick).toHaveBeenCalledExactlyOnceWith({ exclude, difficulty: 'HARD' });
  });

  it('passes an empty query when no params are given', async () => {
    const pick = vi.fn<PassageService['pickRandom']>(() => Promise.resolve(PASSAGE));
    await request(appWith(pick)).get('/api/v1/passages/random');
    expect(pick).toHaveBeenCalledExactlyOnceWith({});
  });

  it.each([
    ['exclude', { exclude: 'not-a-uuid' }],
    ['exclude', { exclude: '' }],
    ['difficulty', { difficulty: 'easy' }],
    ['difficulty', { difficulty: 'IMPOSSIBLE' }],
  ])('rejects a bad %s with 400 VALIDATION_ERROR (%o)', async (field, query) => {
    const pick = vi.fn<PassageService['pickRandom']>(() => Promise.resolve(PASSAGE));
    const res = await request(appWith(pick)).get('/api/v1/passages/random').query(query);
    expect(res.status).toBe(400);
    const { error } = apiErrorSchema.parse(res.body);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual({ field });
    expect(pick).not.toHaveBeenCalled();
  });

  it('rejects a repeated param (array) with 400', async () => {
    const res = await request(appWith(() => Promise.resolve(PASSAGE))).get(
      '/api/v1/passages/random?difficulty=EASY&difficulty=HARD',
    );
    expect(res.status).toBe(400);
  });

  it('answers 404 NOT_FOUND when there are no passages', async () => {
    const res = await request(appWith(() => Promise.resolve(null))).get('/api/v1/passages/random');
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error).toEqual({
      code: 'NOT_FOUND',
      message: 'No passages available',
    });
  });

  it('answers a generic 500 when the service fails', async () => {
    const res = await request(appWith(() => Promise.reject(new Error('connection refused')))).get(
      '/api/v1/passages/random',
    );
    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('connection refused');
  });
});
