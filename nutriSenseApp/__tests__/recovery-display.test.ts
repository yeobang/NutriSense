/**
 * Display mapping locks: recovery_status / uncertainty_level → Korean copy.
 *
 * CLAUDE.md rule: deterministic codes are inputs, not the answer. These
 * tests guard the user-facing strings so a future status enum change can't
 * silently leak raw codes (e.g. "strained") to the home tab.
 */
import {
  getRecoveryStatusDisplay,
  getUncertaintyTag,
} from '../lib/recovery-display';

describe('getRecoveryStatusDisplay', () => {
  it('fresh → positive accent + 회복 잘 됐어요 copy', () => {
    const d = getRecoveryStatusDisplay('fresh');
    expect(d.label).toBe('프레시');
    expect(d.accent).toBe('positive');
    expect(d.sub).toMatch(/회복/);
  });

  it('balanced → neutral accent', () => {
    const d = getRecoveryStatusDisplay('balanced');
    expect(d.label).toBe('균형');
    expect(d.accent).toBe('neutral');
  });

  it('strained → caution accent (not labeled with a fake number)', () => {
    const d = getRecoveryStatusDisplay('strained');
    expect(d.label).toBe('부담');
    expect(d.accent).toBe('caution');
    expect(d.sub).not.toMatch(/[0-9]+\/100/);
  });

  it('insufficient_data → muted, asks for more days', () => {
    const d = getRecoveryStatusDisplay('insufficient_data');
    expect(d.accent).toBe('muted');
    expect(d.sub).toMatch(/며칠/);
  });

  it('null (no rollup yet) → 데이터 없음 + sync CTA copy', () => {
    const d = getRecoveryStatusDisplay(null);
    expect(d.label).toBe('데이터 없음');
    expect(d.accent).toBe('muted');
    expect(d.sub).toMatch(/Apple Health/);
  });

  it('undefined behaves like null (defensive default)', () => {
    expect(getRecoveryStatusDisplay(undefined)).toEqual(
      getRecoveryStatusDisplay(null),
    );
  });

  it('never emits a numeric "N/100" score (CLAUDE.md fabricated-number rule)', () => {
    const statuses = ['fresh', 'balanced', 'strained', 'insufficient_data', null] as const;
    for (const s of statuses) {
      const d = getRecoveryStatusDisplay(s);
      expect(d.label).not.toMatch(/^\d+$/);
      expect(d.sub).not.toMatch(/\d+\s*\/\s*100/);
    }
  });
});

describe('getUncertaintyTag', () => {
  it('low → no tag (clean read)', () => {
    expect(getUncertaintyTag('low')).toBeNull();
  });

  it('medium → 참고용', () => {
    expect(getUncertaintyTag('medium')).toBe('참고용');
  });

  it('high → 신뢰도 낮음', () => {
    expect(getUncertaintyTag('high')).toBe('신뢰도 낮음');
  });

  it('null / undefined → no tag', () => {
    expect(getUncertaintyTag(null)).toBeNull();
    expect(getUncertaintyTag(undefined)).toBeNull();
  });
});
