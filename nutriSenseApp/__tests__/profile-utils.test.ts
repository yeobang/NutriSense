/**
 * Unit tests for `lib/profile-utils.ts`.
 *
 * These helpers feed the analyzer's caution-flag logic — wrong parsing of
 * conditions/medications text, or accepting an impossible date, would
 * silently change which warnings the user sees.
 */
import { parseLines, isValidIsoDate } from '../lib/profile-utils';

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
