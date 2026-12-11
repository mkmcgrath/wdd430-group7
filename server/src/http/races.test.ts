import { apiErrorSchema, raceDetailDtoSchema, type RaceDetailDTO } from '@keyclashr/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { RaceDetailService } from '../races/raceDetailService.js';
import { createTestApp } from '../test/helpers.js';

const RACE_ID = '22222222-2222-4222-8222-222222222222';

const RACE: RaceDetailDTO = {
  id: RACE_ID,
  mode: 'DUEL',
  startedAt: '2026-12-10T18:00:00.000Z',
  endedAt: '2026-12-10T18:01:00.000Z',
  passage: {
    id: '33333333-3333-4333-8333-333333333333',
    text: 'The quick brown fox jumps over the lazy dog.',
    source: 'KeyClashr team',
    difficulty: 'EASY',
  },
  participants: [
    {
      displayName: 'Bryson',
      isGuest: false,
      place: 1,
      result: 'WIN',
      status: 'FINISHED',
      wpm: 65,
      accuracy: 0.98,
      durationMs: 30000,
      wpmSamples: [
        { t: 1, wpm: 45 },
        { t: 2, wpm: 65 },
      ],
    },
    {
      displayName: 'Guesty',
      isGuest: true,
      place: 2,
      result: 'LOSS',
      status: 'FINISHED',
      wpm: 50,
      accuracy: 0.95,
      durationMs: 60000,
      wpmSamples: [
        { t: 1, wpm: 40 },
        { t: 2, wpm: 50 },
      ],
    },
  ],
};

function appWith(getRace: RaceDetailService['getRace']) {
  return createTestApp({
    raceDetails: { getRace },
  });
}

describe('GET /api/v1/races/:id', () => {
  it('returns a saved race with its passage and participants', async () => {
    const getRace = vi.fn<RaceDetailService['getRace']>(() => Promise.resolve(RACE));

    const res = await request(appWith(getRace)).get(`/api/v1/races/${RACE_ID}`);

    expect(res.status).toBe(200);
    expect(raceDetailDtoSchema.parse(res.body)).toEqual(RACE);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(getRace).toHaveBeenCalledExactlyOnceWith(RACE_ID);
  });

  it('allows guests to view saved races without authentication', async () => {
    const getRace = vi.fn<RaceDetailService['getRace']>(() => Promise.resolve(RACE));

    const res = await request(appWith(getRace)).get(`/api/v1/races/${RACE_ID}`);

    expect(res.status).toBe(200);
    expect(getRace).toHaveBeenCalledExactlyOnceWith(RACE_ID);
  });

  it('rejects an invalid race ID with 400', async () => {
    const getRace = vi.fn<RaceDetailService['getRace']>(() => Promise.resolve(RACE));

    const res = await request(appWith(getRace)).get('/api/v1/races/not-a-uuid');

    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(getRace).not.toHaveBeenCalled();
  });

  it('returns 404 when the race does not exist', async () => {
    const getRace = vi.fn<RaceDetailService['getRace']>(() => Promise.resolve(null));

    const res = await request(appWith(getRace)).get(`/api/v1/races/${RACE_ID}`);

    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Race not found',
    });
  });

  it('returns a generic 500 when retrieving a race fails unexpectedly', async () => {
    const getRace = vi.fn<RaceDetailService['getRace']>(() =>
      Promise.reject(new Error('database connection failed')),
    );

    const res = await request(appWith(getRace)).get(`/api/v1/races/${RACE_ID}`);

    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('database connection failed');
  });
});
