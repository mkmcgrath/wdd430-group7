
import {
  apiErrorSchema,
  practiceResultResponseSchema,
  type PracticeResultInput,
} from '@keyclashr/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { PracticeResultService } from '../races/practiceResultService.js';
import { AppError } from './errors.js';
import { createTestApp } from '../test/helpers.js';

const USER = {
  userId: '11111111-1111-4111-8111-111111111111',
  username: 'Bryson',
};

const RACE_ID = '22222222-2222-4222-8222-222222222222';

const INPUT: PracticeResultInput = {
  passageId: '33333333-3333-4333-8333-333333333333',
  durationMs: 30000,
  totalKeystrokes: 105,
  errorKeystrokes: 5,
  wpmSamples: [
    { t: 1, wpm: 30 },
    { t: 2, wpm: 40 },
  ],
};

function appWith(savePracticeResult: PracticeResultService['savePracticeResult']) {
  return createTestApp({
    practiceResults: { savePracticeResult },
    resolveSession: () => Promise.resolve(USER),
  });
}

describe('POST /api/v1/practice-results', () => {
  it('saves a completed practice result and returns 201', async () => {
    const save = vi.fn<PracticeResultService['savePracticeResult']>(() =>
      Promise.resolve({ raceId: RACE_ID }),
    );

    const res = await request(appWith(save))
      .post('/api/v1/practice-results')
      .set('Cookie', 'kc_session=test')
      .send(INPUT);

    expect(res.status).toBe(201);
    expect(practiceResultResponseSchema.parse(res.body)).toEqual({
      raceId: RACE_ID,
    });
    expect(save).toHaveBeenCalledExactlyOnceWith(USER, INPUT);
  });

  it('requires authentication', async () => {
    const save = vi.fn<PracticeResultService['savePracticeResult']>();

    const app = createTestApp({
      practiceResults: { savePracticeResult: save },
    });

    const res = await request(app)
      .post('/api/v1/practice-results')
      .send(INPUT);

    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    expect(save).not.toHaveBeenCalled();
  });

  it('rejects invalid input with 400', async () => {
    const save = vi.fn<PracticeResultService['savePracticeResult']>(() =>
      Promise.resolve({ raceId: RACE_ID }),
    );

    const res = await request(appWith(save))
      .post('/api/v1/practice-results')
      .set('Cookie', 'kc_session=test')
      .send({ ...INPUT, durationMs: 0 });

    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(save).not.toHaveBeenCalled();
  });

  it('returns 404 when the passage does not exist', async () => {
    const save = vi.fn<PracticeResultService['savePracticeResult']>(() =>
      Promise.reject(new AppError('NOT_FOUND', 'Passage not found')),
    );

    const res = await request(appWith(save))
      .post('/api/v1/practice-results')
      .set('Cookie', 'kc_session=test')
      .send(INPUT);

    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('returns a generic 500 when saving fails unexpectedly', async () => {
    const save = vi.fn<PracticeResultService['savePracticeResult']>(() =>
      Promise.reject(new Error('database connection failed')),
    );

    const res = await request(appWith(save))
      .post('/api/v1/practice-results')
      .set('Cookie', 'kc_session=test')
      .send(INPUT);

    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('database connection failed');
  });
});
