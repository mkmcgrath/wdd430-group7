import { describe, expect, it } from 'vitest';
import { validateProgress } from './progress.js';
const previous = { position: 40, totalKeystrokes: 50, errorKeystrokes: 5 };
describe('state-dependent progress validation', () => {
  it('allows backspacing and unchanged counters', () => {
    expect(validateProgress({ ...previous, position: 30 }, previous, 100, 5000)).toBeNull();
  });
  it.each([
    { ...previous, position: -1 },
    { ...previous, position: 101 },
    { ...previous, totalKeystrokes: 49 },
    { ...previous, errorKeystrokes: 4 },
    { ...previous, errorKeystrokes: 51 },
    { ...previous, position: 46 },
  ])('rejects invalid bounds or counters: %j', (next) => {
    expect(validateProgress(next, previous, 100, 5000)).toBe('invalid');
  });
  it('applies the plausibility limit including exactly one second of tolerance', () => {
    const next = { position: 100, totalKeystrokes: 100, errorKeystrokes: 0 };
    const zero = { position: 0, totalKeystrokes: 0, errorKeystrokes: 0 };
    expect(validateProgress(next, zero, 100, 3800)).toBeNull();
    expect(validateProgress(next, zero, 100, 3799)).toBe('implausible');
    expect(validateProgress(next, zero, 100, -1)).toBe('invalid');
  });
});
