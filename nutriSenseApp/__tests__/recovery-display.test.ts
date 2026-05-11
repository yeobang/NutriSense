/**
 * Tests for lib/recovery-display.ts — engine codes → Korean display strings.
 *
 * Covers BOTH helper sets:
 *   1. Card-style (statusDisplay / cautionLabel / focusLabel / stackTopicLabel /
 *      alignmentLabel / uncertaintyLabel / evidenceLevelLabel / sourceTypeLabel /
 *      formatDose) used by RecoveryTodayCard.
 *   2. Hero-style (getRecoveryStatusDisplay / getUncertaintyTag) used by
 *      RecoveryHero.
 *
 * Locking the Korean strings here keeps the wearable-first surface consistent
 * and prevents unsupervised AI-style paraphrasing in components.
 */
import {
  RECOVERY_DISCLAIMER,
  alignmentLabel,
  cautionDeltaLabel,
  cautionLabel,
  evidenceLevelLabel,
  focusLabel,
  sourceTypeLabel,
  statusDisplay,
  uncertaintyLabel,
} from '../lib/recovery-display';

describe('statusDisplay', () => {
  it.each([
    ['fresh', '좋아요'],
    ['balanced', '약간 부담'],
    ['strained', '회복이 부족'],
    ['insufficient_data', '데이터가 더'],
  ] as const)('%s status copy is recognisable', (status, expected) => {
    const d = statusDisplay(status);
    expect(d.headline + ' ' + d.detail).toContain(expected);
  });

  it('insufficient_data uses the textSecondary tone (not warning)', () => {
    expect(statusDisplay('insufficient_data').toneToken).toBe('textSecondary');
  });

  it('strained uses error tone, fresh uses success tone', () => {
    expect(statusDisplay('strained').toneToken).toBe('error');
    expect(statusDisplay('fresh').toneToken).toBe('success');
  });
});

describe('cautionLabel', () => {
  it.each([
    ['RHR_HIGHLY_ELEVATED', '안정시 심박'],
    ['HRV_STRONG_DOWNTREND', 'HRV'],
    ['LOW_DEEP_SLEEP', '깊은 수면'],
    ['SLEEP_SEVERE_DEFICIT', '수면 부족'],
  ])('%s maps to a Korean phrase', (code, expected) => {
    expect(cautionLabel({ code, severity: 'caution' })).toContain(expected);
  });

  it('unknown code falls back to the raw code (not a fabricated string)', () => {
    expect(cautionLabel({ code: 'UNKNOWN_CODE_XYZ', severity: 'info' })).toBe(
      'UNKNOWN_CODE_XYZ',
    );
  });
});

describe('cautionDeltaLabel', () => {
  it('formats positive delta_pct with sign and percent', () => {
    expect(cautionDeltaLabel({ code: 'X', delta_pct: 7.7, severity: 'caution' })).toBe('+7.7%');
  });

  it('formats negative delta_pct without extra sign', () => {
    expect(cautionDeltaLabel({ code: 'X', delta_pct: -24.2, severity: 'caution' })).toBe('-24.2%');
  });

  it('formats delta_hours in 시간 units', () => {
    expect(cautionDeltaLabel({ code: 'X', delta_hours: -1.4, severity: 'caution' })).toBe('-1.4시간');
  });

  it('returns empty string when no delta provided', () => {
    expect(cautionDeltaLabel({ code: 'X', severity: 'caution' })).toBe('');
  });
});

describe('focusLabel', () => {
  it('maps known focus codes to Korean labels', () => {
    expect(focusLabel('sleep')).toBe('수면 점검');
    expect(focusLabel('stack_review')).toBe('영양제 점검');
    expect(focusLabel('professional_review_if_persistent')).toContain('전문가');
  });

  it('falls back to raw code on unknown', () => {
    expect(focusLabel('not_a_real_focus')).toBe('not_a_real_focus');
  });
});

describe('alignmentLabel', () => {
  it('consistent / divergent get human strings', () => {
    expect(alignmentLabel('consistent')).toContain('일치');
    expect(alignmentLabel('divergent')).toContain('차이');
  });

  it('neutral renders as empty string (no badge shown)', () => {
    expect(alignmentLabel('neutral')).toBe('');
  });
});

describe('uncertaintyLabel', () => {
  it.each(['low', 'medium', 'high'] as const)('%s level has a Korean label', (level) => {
    expect(uncertaintyLabel(level)).toBeTruthy();
  });
});

describe('evidenceLevelLabel + sourceTypeLabel', () => {
  it('maps evidence_level codes', () => {
    expect(evidenceLevelLabel('moderate')).toBe('근거 보통');
    expect(evidenceLevelLabel('consensus_guideline')).toBe('권위 지침');
  });

  it('maps source_type codes', () => {
    expect(sourceTypeLabel('peer_reviewed_paper')).toBe('동료심사 논문');
    expect(sourceTypeLabel('expert_summary')).toBe('전문가 정리');
  });

  it('falls back to raw code on unknown', () => {
    expect(evidenceLevelLabel('xyz')).toBe('xyz');
    expect(sourceTypeLabel('xyz')).toBe('xyz');
  });
});

describe('RECOVERY_DISCLAIMER', () => {
  it('includes the medical-safe phrase verbatim (CLAUDE.md rule)', () => {
    expect(RECOVERY_DISCLAIMER).toContain('참고용');
    expect(RECOVERY_DISCLAIMER).toContain('전문가');
  });
});

describe('stack-insight helpers', () => {
  // These imports are local to keep top-of-file import block minimal.
  const { stackTopicLabel, formatDose } = require('../lib/recovery-display');

  it('stackTopicLabel maps known topics', () => {
    expect(stackTopicLabel('magnesium_and_sleep')).toContain('수면');
    expect(stackTopicLabel('iron_and_endurance')).toContain('지구력');
  });

  it('stackTopicLabel falls back to raw topic on unknown', () => {
    expect(stackTopicLabel('totally_made_up')).toBe('totally_made_up');
  });

  it('formatDose returns "200mg" for integer quantity', () => {
    expect(formatDose(200, 'mg')).toBe('200mg');
  });

  it('formatDose returns empty string when quantity is null', () => {
    expect(formatDose(null, 'mg')).toBe('');
    expect(formatDose(200, null)).toBe('');
  });

  it('formatDose preserves decimal quantities', () => {
    expect(formatDose(1.5, 'g')).toBe('1.5g');
  });
});

// ---------------------------------------------------------------------------
// Hero-style display tests (from main) — same file because both helper sets
// live together in lib/recovery-display.ts.
// ---------------------------------------------------------------------------

const { getRecoveryStatusDisplay: heroDisplay, getUncertaintyTag: uncertaintyTag } =
  require('../lib/recovery-display');

describe('getRecoveryStatusDisplay (hero copy)', () => {
  const getRecoveryStatusDisplay = heroDisplay;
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

describe('getUncertaintyTag (hero copy)', () => {
  const getUncertaintyTag = uncertaintyTag;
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
