import { describe, expect, it } from 'vitest';
import {
  formatSeconds,
  styleForSeries,
  summarizeWpm,
  toWpmRows,
  WPM_SERIES_STYLES,
  type WpmSeries,
} from './wpmData';

const alice: WpmSeries = {
  name: 'Alice',
  samples: [
    { t: 1, wpm: 40 },
    { t: 2, wpm: 72.6 },
    { t: 3, wpm: 65.2 },
  ],
};

const bob: WpmSeries = {
  name: 'Bob',
  samples: [
    { t: 1, wpm: 30 },
    { t: 2.5, wpm: 35 },
  ],
};

describe('toWpmRows', () => {
  it('merges series into rows sorted by time, with null where a player has no sample', () => {
    expect(toWpmRows([alice, bob])).toEqual([
      { t: 1, wpm: [40, 30] },
      { t: 2, wpm: [72.6, null] },
      { t: 2.5, wpm: [null, 35] },
      { t: 3, wpm: [65.2, null] },
    ]);
  });

  it('sorts out-of-order samples', () => {
    const shuffled: WpmSeries = {
      name: 'You',
      samples: [
        { t: 3, wpm: 3 },
        { t: 1, wpm: 1 },
      ],
    };
    expect(toWpmRows([shuffled]).map((row) => row.t)).toEqual([1, 3]);
  });

  it('returns no rows when nobody has samples', () => {
    expect(toWpmRows([])).toEqual([]);
    expect(toWpmRows([{ name: 'You', samples: [] }])).toEqual([]);
  });
});

describe('summarizeWpm', () => {
  it("states each player's rounded peak (with its time) and last WPM", () => {
    expect(summarizeWpm([alice, bob])).toBe(
      'Alice peaked at 73 WPM at 2 s and ended at 65 WPM. ' +
        'Bob peaked at 35 WPM at 2.5 s and ended at 35 WPM.',
    );
  });

  it('keeps the first sample when the peak is tied', () => {
    const flat: WpmSeries = {
      name: 'You',
      samples: [
        { t: 1, wpm: 50 },
        { t: 2, wpm: 50 },
      ],
    };
    expect(summarizeWpm([flat])).toBe('You peaked at 50 WPM at 1 s and ended at 50 WPM.');
  });

  it('says so when a player has no samples', () => {
    expect(summarizeWpm([{ name: 'Bob', samples: [] }])).toBe('Bob: no WPM samples were recorded.');
  });
});

describe('formatSeconds', () => {
  it('shows at most one decimal and drops a trailing .0', () => {
    expect(formatSeconds(0)).toBe('0 s');
    expect(formatSeconds(12)).toBe('12 s');
    expect(formatSeconds(12.44)).toBe('12.4 s');
    expect(formatSeconds(12.96)).toBe('13 s');
  });
});

describe('styleForSeries', () => {
  it('gives each line a different colour and dash pattern', () => {
    const [first, second] = [styleForSeries(0), styleForSeries(1)];
    expect(first.stroke).not.toBe(second.stroke);
    expect(first.strokeDasharray).not.toBe(second.strokeDasharray);
  });

  it('cycles when there are more series than styles', () => {
    expect(styleForSeries(WPM_SERIES_STYLES.length)).toBe(styleForSeries(0));
  });
});
