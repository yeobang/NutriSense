/**
 * Unit tests for `lib/dashboard-utils.ts`.
 *
 * The avatar-initial helper drives the user's profile glyph in the header.
 * The supplement-color helper anchors visual identity across sessions —
 * same name must always pick the same swatch, otherwise the user's stack
 * shifts colors every render.
 */
import { getInitials, getSupplementColor } from '../lib/dashboard-utils';

describe('getInitials', () => {
  it('returns "?" for null / undefined / empty', () => {
    expect(getInitials(null)).toBe('?');
    expect(getInitials(undefined)).toBe('?');
    expect(getInitials('')).toBe('?');
  });

  it('takes the first 2 word initials, uppercased', () => {
    expect(getInitials('Hong Gildong')).toBe('HG');
    expect(getInitials('alice bob carol')).toBe('AB');
  });

  it('returns a single letter when the name is one word', () => {
    expect(getInitials('Yoojin')).toBe('Y');
  });

  it('keeps Korean characters uppercase identity', () => {
    // Korean has no case — uppercase is a no-op, so first chars come through.
    expect(getInitials('홍 길동')).toBe('홍길');
  });
});

describe('getSupplementColor', () => {
  it('is deterministic — same name → same color object', () => {
    const a = getSupplementColor('Vitamin D3');
    const b = getSupplementColor('Vitamin D3');
    expect(a).toEqual(b);
  });

  it('returns a fixed-shape color object', () => {
    const result = getSupplementColor('Magnesium');
    expect(result).toEqual(
      expect.objectContaining({
        color: expect.stringMatching(/^#/),
        iconColor: expect.stringMatching(/^#/),
      }),
    );
  });

  it('different names produce results from the same 6-color palette', () => {
    const palette = new Set<string>();
    ['A', 'BB', 'CCC', 'DDDD', 'EEEEE', 'FFFFFF', 'GGGGGGG'].forEach((n) => {
      palette.add(getSupplementColor(n).color);
    });
    expect(palette.size).toBeLessThanOrEqual(6);
  });

  it('handles empty input without crashing (defaults to first swatch)', () => {
    const result = getSupplementColor('');
    expect(result.color).toBe('#FEF3C7');
  });
});
