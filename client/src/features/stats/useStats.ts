import {
  raceHistoryPageSchema,
  statsDtoSchema,
  type MyRacesQuery,
  type Paginated,
  type RaceHistoryItemDTO,
  type StatsDTO,
  type StatsQuery,
} from '@keyclashr/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiClient } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';

const toSearch = (query: Readonly<Record<string, string | number>>): string =>
  new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)])).toString();

export function fetchStats(query: StatsQuery, signal?: AbortSignal): Promise<StatsDTO> {
  return apiClient(`/me/stats?${toSearch(query)}`, { schema: statsDtoSchema, signal });
}

export function fetchMyRaces(
  query: MyRacesQuery,
  signal?: AbortSignal,
): Promise<Paginated<RaceHistoryItemDTO>> {
  return apiClient(`/me/races?${toSearch(query)}`, { schema: raceHistoryPageSchema, signal });
}

/** `GET /me/stats` for the current filters (FR-STATS-1 to FR-STATS-5). */
export function useStats(query: StatsQuery) {
  return useQuery({
    queryKey: queryKeys.stats(query),
    queryFn: ({ signal }) => fetchStats(query, signal),
  });
}

/** `GET /me/races`. Keeps the last page on screen while the next one loads (FR-STATS-6). */
export function useMyRaces(query: MyRacesQuery) {
  return useQuery({
    queryKey: queryKeys.myRaces(query),
    queryFn: ({ signal }) => fetchMyRaces(query, signal),
    placeholderData: keepPreviousData,
  });
}
