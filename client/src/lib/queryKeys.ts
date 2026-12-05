import type { MyRacesQuery, StatsQuery } from '@keyclashr/shared';

/**
 * Every TanStack Query key lives here (§15.2). The first element is the key's root, so a
 * mutation can invalidate all variants at once, e.g.
 * `queryClient.invalidateQueries({ queryKey: queryKeys.statsRoot })`.
 */
export const queryKeys = {
  /** `GET /auth/me`. Invalidate after login, register and logout. */
  me: ['me'] as const,

  statsRoot: ['stats'] as const,
  /** `GET /me/stats` */
  stats: (query: StatsQuery) => ['stats', query] as const,

  myRacesRoot: ['myRaces'] as const,
  /** `GET /me/races` */
  myRaces: (query: MyRacesQuery) => ['myRaces', query] as const,

  /** `GET /races/:id` */
  race: (id: string) => ['race', id] as const,
} as const;
