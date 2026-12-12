import { describe, expect, it } from 'vitest';
import { parseStatsFilters, toStatsSearch } from './useStatsFilters';

const parse = (search: string) => parseStatsFilters(new URLSearchParams(search));

describe('parseStatsFilters (FR-STATS-5)', () => {
  it('defaults to the last 30 days, all modes, page 1', () => {
    expect(parse('')).toEqual({ range: '30d', mode: 'all', page: 1 });
  });

  it('reads valid values', () => {
    expect(parse('range=7d&mode=duel&page=3')).toEqual({ range: '7d', mode: 'duel', page: 3 });
  });

  it('falls back to defaults for anything invalid', () => {
    expect(parse('range=1y&mode=SOLO&page=0')).toEqual({ range: '30d', mode: 'all', page: 1 });
    expect(parse('page=2.5')).toMatchObject({ page: 1 });
    expect(parse('page=abc')).toMatchObject({ page: 1 });
  });
});

describe('toStatsSearch', () => {
  it('leaves defaults out of the URL', () => {
    expect(toStatsSearch({ range: '30d', mode: 'all', page: 1 }).toString()).toBe('');
    expect(toStatsSearch({ range: 'all', mode: 'solo', page: 2 }).toString()).toBe(
      'range=all&mode=solo&page=2',
    );
  });
});
