/**
 * Unit tests for `lib/profile-utils.ts`.
 *
 * These helpers feed the analyzer's caution-flag logic — wrong parsing of
 * conditions/medications text, or accepting an impossible date, would
 * silently change which warnings the user sees.
 */
import {
  activityToFrequency,
  isValidIsoDate,
  parseLines,
  parsePositiveNumber,
} from '../lib/profile-utils';

describe('parseLines', () => {
  it('returns empty array for empty input', () => {
    expect(parseLines('')).toEqual([]);
  });

  it('returns empty array for whitespace-only input', () => {
    expect(parseLines('   \n\t\n  ')).toEqual([]);
  });

  it('trims surrounding whitespace from each line', () => {
    expect(parseLines('  warfarin  \n  metformin\n')).toEqual(['warfarin', 'metformin']);
  });

  it('drops empty lines between content lines', () => {
    expect(parseLines('A\n\n\nB\n\nC')).toEqual(['A', 'B', 'C']);
  });

  it('keeps Korean condition labels as-is', () => {
    expect(parseLines('고혈압\n갑상선 기능저하증')).toEqual([
      '고혈압',
      '갑상선 기능저하증',
    ]);
  });

  it('handles a single line without trailing newline', () => {
    expect(parseLines('aspirin')).toEqual(['aspirin']);
  });
});

describe('isValidIsoDate', () => {
  it('accepts a real calendar date', () => {
    expect(isValidIsoDate('1990-05-12')).toBe(true);
  });

  it('accepts leap-day on a leap year', () => {
    expect(isValidIsoDate('2000-02-29')).toBe(true);
  });

  it('rejects leap-day on a non-leap year', () => {
    // new Date(Date.UTC(...)) would silently roll into March 1 — the helper
    // must catch this with the round-trip check.
    expect(isValidIsoDate('2023-02-29')).toBe(false);
  });

  it('rejects calendar-impossible dates that JS would normalize', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-04-31')).toBe(false);
  });

  it('rejects out-of-range months', () => {
    expect(isValidIsoDate('2026-00-15')).toBe(false);
    expect(isValidIsoDate('2026-13-15')).toBe(false);
  });

  it('rejects out-of-range days', () => {
    expect(isValidIsoDate('2026-05-00')).toBe(false);
    expect(isValidIsoDate('2026-05-32')).toBe(false);
  });

  it('rejects formats that miss the YYYY-MM-DD shape', () => {
    expect(isValidIsoDate('2026-5-12')).toBe(false);
    expect(isValidIsoDate('26-05-12')).toBe(false);
    expect(isValidIsoDate('2026/05/12')).toBe(false);
    expect(isValidIsoDate('05-12-2026')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
    expect(isValidIsoDate('   ')).toBe(false);
  });

  it('rejects strings that have extra characters around a valid date', () => {
    expect(isValidIsoDate('2026-05-12T10:00:00Z')).toBe(false);
    expect(isValidIsoDate(' 2026-05-12 ')).toBe(false);
  });
});

describe('parsePositiveNumber', () => {
  it('parses a plain integer string', () => {
    expect(parsePositiveNumber('70', 20, 250)).toBe(70);
  });

  it('parses a decimal and rounds to one decimal place', () => {
    expect(parsePositiveNumber('70.55', 20, 250)).toBe(70.6);
    expect(parsePositiveNumber('175.4', 50, 250)).toBe(175.4);
  });

  it('trims surrounding whitespace', () => {
    expect(parsePositiveNumber('  72  ', 20, 250)).toBe(72);
  });

  it('returns null for empty / whitespace input', () => {
    expect(parsePositiveNumber('', 20, 250)).toBeNull();
    expect(parsePositiveNumber('   ', 20, 250)).toBeNull();
  });

  it('returns null for non-numeric input (never coerces silently)', () => {
    expect(parsePositiveNumber('abc', 20, 250)).toBeNull();
    expect(parsePositiveNumber('70kg', 20, 250)).toBeNull();
    expect(parsePositiveNumber('NaN', 20, 250)).toBeNull();
  });

  it('returns null when below min (analyzer never reads an out-of-range value)', () => {
    expect(parsePositiveNumber('15', 20, 250)).toBeNull();
  });

  it('returns null when above max', () => {
    expect(parsePositiveNumber('300', 20, 250)).toBeNull();
  });

  it('accepts exact bounds (inclusive)', () => {
    expect(parsePositiveNumber('20', 20, 250)).toBe(20);
    expect(parsePositiveNumber('250', 20, 250)).toBe(250);
  });
});

describe('activityToFrequency', () => {
  it.each([
    ['sedentary', 0],
    ['light', 2],
    ['moderate', 4],
    ['active', 6],
  ])('%s → %d sessions per week', (label, expected) => {
    expect(activityToFrequency(label)).toBe(expected);
  });

  it('returns null when no choice was made', () => {
    expect(activityToFrequency(null)).toBeNull();
  });

  it('returns null for an unknown label (defensive — never invents a frequency)', () => {
    expect(activityToFrequency('weekend_warrior')).toBeNull();
  });
});
