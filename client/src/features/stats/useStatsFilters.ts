import {
  statsModeSchema,
  statsRangeSchema,
  type StatsMode,
  type StatsRange,
} from '@keyclashr/shared';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

export type StatsFilters = { range: StatsRange; mode: StatsMode; page: number };

const DEFAULTS: Readonly<StatsFilters> = { range: '30d', mode: 'all', page: 1 };

/** Reads the filters from a query string; anything missing or invalid falls back to its default. */
export function parseStatsFilters(params: URLSearchParams): StatsFilters {
  const range = statsRangeSchema.safeParse(params.get('range'));
  const mode = statsModeSchema.safeParse(params.get('mode'));
  const page = Number(params.get('page'));
  return {
    range: range.success ? range.data : DEFAULTS.range,
    mode: mode.success ? mode.data : DEFAULTS.mode,
    page: Number.isInteger(page) && page >= 1 ? page : DEFAULTS.page,
  };
}

/** The query string for `filters`, leaving out defaults so `/stats` stays clean. */
export function toStatsSearch(filters: StatsFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.range !== DEFAULTS.range) params.set('range', filters.range);
  if (filters.mode !== DEFAULTS.mode) params.set('mode', filters.mode);
  if (filters.page !== DEFAULTS.page) params.set('page', String(filters.page));
  return params;
}

/**
 * Stats filters and history page, kept in the URL (FR-STATS-5) so they survive reloads, can be
 * shared, and work with Back. Changing range or mode goes back to page 1.
 */
export function useStatsFilters() {
  const [params, setParams] = useSearchParams();
  const filters = parseStatsFilters(params);

  const update = useCallback(
    (change: Partial<StatsFilters>) => {
      setParams((current) => {
        const next = { ...parseStatsFilters(current), ...change };
        if (change.range !== undefined || change.mode !== undefined) next.page = change.page ?? 1;
        return toStatsSearch(next);
      });
    },
    [setParams],
  );

  return { filters, update };
}
