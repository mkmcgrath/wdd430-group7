import {
  apiErrorSchema,
  raceHistoryPageSchema,
  statsDtoSchema,
  type Paginated,
  type RaceHistoryItemDTO,
  type StatsDTO,
} from '@keyclashr/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { StatsService } from '../stats/statsService.js';
import { createTestApp } from '../test/helpers.js';

const USER = { userId: '11111111-1111-4111-8111-111111111111', username: 'matthew' };

const HISTORY: Paginated<RaceHistoryItemDTO> = {
  items: [
    {
      raceId: '22222222-2222-4222-8222-222222222222',
      mode: 'DUEL',
      startedAt: '2026-12-11T18:00:00.000Z',
      opponentName: 'Bryson',
      wpm: 71.5,
      accuracy: 0.97,
      result: 'WIN',
      status: 'FINISHED',
    },
  ],
  page: 2,
  pageSize: 1,
  totalItems: 3,
  totalPages: 3,
};

const STATS: StatsDTO = {
  range: '7d',
  mode: 'solo',
  summary: {
    totalRaces: 1,
    wins: 0,
    losses: 0,
    draws: 0,
    bestWpm: 64,
    avgWpmLast10: 64,
    avgAccuracy: 0.95,
  },
  trend: [
    {
      raceId: '33333333-3333-4333-8333-333333333333',
      startedAt: '2026-12-11T17:00:00.000Z',
      wpm: 64,
      accuracy: 0.95,
      mode: 'SOLO',
      rollingAvgWpm: 64,
    },
  ],
};

function setup({ loggedIn = true } = {}) {
  const getHistory = vi.fn<StatsService['getHistory']>(() => Promise.resolve(HISTORY));
  const getStats = vi.fn<StatsService['getStats']>(() => Promise.resolve(STATS));
  const app = createTestApp({
    stats: { getHistory, getStats },
    resolveSession: () => Promise.resolve(loggedIn ? USER : null),
  });
  return { app, getHistory, getStats };
}

describe('GET /api/v1/me/races', () => {
  it("returns a page of the user's races", async () => {
    const { app, getHistory } = setup();

    const res = await request(app)
      .get('/api/v1/me/races?page=2&pageSize=1&mode=duel')
      .set('Cookie', 'kc_session=t');

    expect(res.status).toBe(200);
    expect(raceHistoryPageSchema.parse(res.body)).toEqual(HISTORY);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(getHistory).toHaveBeenCalledExactlyOnceWith(USER.userId, {
      page: 2,
      pageSize: 1,
      mode: 'duel',
    });
  });

  it('defaults to the first page of 20, all modes (FR-STATS-6)', async () => {
    const { app, getHistory } = setup();

    await request(app).get('/api/v1/me/races').set('Cookie', 'kc_session=t');

    expect(getHistory).toHaveBeenCalledExactlyOnceWith(USER.userId, {
      page: 1,
      pageSize: 20,
      mode: 'all',
    });
  });

  it('requires a logged-in user', async () => {
    const { app, getHistory } = setup({ loggedIn: false });

    const res = await request(app).get('/api/v1/me/races');

    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    expect(getHistory).not.toHaveBeenCalled();
  });

  it.each([
    ['page=0', 'page'],
    ['page=abc', 'page'],
    ['pageSize=101', 'pageSize'],
    ['mode=SOLO', 'mode'],
  ])('rejects %s with 400', async (query, field) => {
    const { app, getHistory } = setup();

    const res = await request(app).get(`/api/v1/me/races?${query}`).set('Cookie', 'kc_session=t');

    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { field },
    });
    expect(getHistory).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/me/stats', () => {
  it("returns the user's stats for the range and mode", async () => {
    const { app, getStats } = setup();

    const res = await request(app)
      .get('/api/v1/me/stats?range=7d&mode=solo')
      .set('Cookie', 'kc_session=t');

    expect(res.status).toBe(200);
    expect(statsDtoSchema.parse(res.body)).toEqual(STATS);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(getStats).toHaveBeenCalledExactlyOnceWith(USER.userId, { range: '7d', mode: 'solo' });
  });

  it('defaults to the last 30 days, all modes (FR-STATS-5)', async () => {
    const { app, getStats } = setup();

    await request(app).get('/api/v1/me/stats').set('Cookie', 'kc_session=t');

    expect(getStats).toHaveBeenCalledExactlyOnceWith(USER.userId, { range: '30d', mode: 'all' });
  });

  it('requires a logged-in user', async () => {
    const { app, getStats } = setup({ loggedIn: false });

    const res = await request(app).get('/api/v1/me/stats');

    expect(res.status).toBe(401);
    expect(getStats).not.toHaveBeenCalled();
  });

  it.each([
    ['range=90d', 'range'],
    ['mode=everything', 'mode'],
  ])('rejects %s with 400', async (query, field) => {
    const { app, getStats } = setup();

    const res = await request(app).get(`/api/v1/me/stats?${query}`).set('Cookie', 'kc_session=t');

    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { field },
    });
    expect(getStats).not.toHaveBeenCalled();
  });

  it('returns a generic 500 when the stats query fails', async () => {
    const getStats = vi.fn<StatsService['getStats']>(() =>
      Promise.reject(new Error('relation "RaceParticipant" does not exist')),
    );
    const app = createTestApp({
      stats: { getStats, getHistory: vi.fn<StatsService['getHistory']>() },
      resolveSession: () => Promise.resolve(USER),
    });

    const res = await request(app).get('/api/v1/me/stats').set('Cookie', 'kc_session=t');

    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('INTERNAL');
    expect(JSON.stringify(res.body)).not.toContain('RaceParticipant');
  });
});
