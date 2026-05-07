/**
 * Unit tests for `lib/result-summary-utils.ts`.
 *
 * `buildDecisionSummary` produces the medical-safe Korean copy the user
 * reads on the today's-read hero. Drift in any of the 5 branches changes
 * what the user is told about their stack, so each branch is locked here.
 *
 * The classification + reason mappings are also locked so a backend-side
 * rename of a reason code surfaces as a failing test rather than a
 * silently-blank label.
 */
import type { AnalysisClassificationItem } from '../lib/backend-api';
import {
  buildDecisionSummary,
  buildPrimaryLabel,
  classificationLabel,
  classificationTone,
  overallStatusIcon,
  overallStatusLabel,
  overallStatusTone,
  parseQuantity,
  reasonLabel,
  sortByPriority,
} from '../lib/result-summary-utils';

function makeItem(
  partial: Partial<AnalysisClassificationItem>,
): AnalysisClassificationItem {
  return {
    nutrient_entry_id: 'e1',
    catalog_id: null,
    name: 'X',
    quantity: 100,
    unit: 'mg',
    classification: 'keep',
    reason_code: 'WITHIN_RANGE',
    ...partial,
  };
}

describe('parseQuantity', () => {
  it.each([
    ['100', 100],
    ['  250.5  ', 250.5],
    ['1e3', 1000],
    ['0', 0],
  ])('parses "%s" to %s', (input, expected) => {
    expect(parseQuantity(input)).toBe(expected);
  });

  it('returns null for empty / whitespace / non-numeric input', () => {
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('   ')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });

  it('returns null for non-finite values', () => {
    expect(parseQuantity('Infinity')).toBeNull();
    expect(parseQuantity('-Infinity')).toBeNull();
    expect(parseQuantity('NaN')).toBeNull();
  });

  it('takes the leading numeric token (parseFloat behavior)', () => {
    // The screen uses this for free-text quantity inputs like "1000mg".
    expect(parseQuantity('1000mg')).toBe(1000);
    expect(parseQuantity('500 IU')).toBe(500);
  });
});

describe('sortByPriority', () => {
  it('orders reduce → unclassified → consider_adding → keep', () => {
    const items = [
      makeItem({ nutrient_entry_id: 'a', classification: 'keep' }),
      makeItem({ nutrient_entry_id: 'b', classification: 'reduce' }),
      makeItem({ nutrient_entry_id: 'c', classification: 'consider_adding' }),
      makeItem({ nutrient_entry_id: 'd', classification: 'unclassified' }),
    ];
    const result = sortByPriority(items).map((i) => i.nutrient_entry_id);
    expect(result).toEqual(['b', 'd', 'c', 'a']);
  });

  it('does not mutate the input array', () => {
    const items = [
      makeItem({ nutrient_entry_id: 'a', classification: 'keep' }),
      makeItem({ nutrient_entry_id: 'b', classification: 'reduce' }),
    ];
    const before = items.map((i) => i.nutrient_entry_id);
    sortByPriority(items);
    expect(items.map((i) => i.nutrient_entry_id)).toEqual(before);
  });

  it('treats unknown classifications as consider_adding-priority (rank 2)', () => {
    const items = [
      makeItem({ nutrient_entry_id: 'a', classification: 'keep' }),
      makeItem({ nutrient_entry_id: 'b', classification: 'unknown_kind' as any }),
      makeItem({ nutrient_entry_id: 'c', classification: 'reduce' }),
    ];
    const result = sortByPriority(items).map((i) => i.nutrient_entry_id);
    expect(result).toEqual(['c', 'b', 'a']);
  });
});

describe('buildPrimaryLabel', () => {
  it('returns "저장 중..." while saving regardless of status', () => {
    expect(buildPrimaryLabel('on_track', true)).toBe('저장 중...');
    expect(buildPrimaryLabel('attention_needed', true)).toBe('저장 중...');
    expect(buildPrimaryLabel(undefined, true)).toBe('저장 중...');
  });

  it('returns "확인 후 저장" when attention is needed', () => {
    expect(buildPrimaryLabel('attention_needed', false)).toBe('확인 후 저장');
  });

  it('returns "저장" by default (on_track / incomplete / undefined)', () => {
    expect(buildPrimaryLabel('on_track', false)).toBe('저장');
    expect(buildPrimaryLabel('incomplete', false)).toBe('저장');
    expect(buildPrimaryLabel(undefined, false)).toBe('저장');
  });
});

describe('overall status helpers', () => {
  it('maps each status to label, tone, and icon consistently', () => {
    expect(overallStatusLabel('on_track')).toBe('복용 가능');
    expect(overallStatusTone('on_track')).toBe('keep');
    expect(overallStatusIcon('on_track')).toBe('checkmark-circle-outline');

    expect(overallStatusLabel('attention_needed')).toBe('주의 필요');
    expect(overallStatusTone('attention_needed')).toBe('warning');
    expect(overallStatusIcon('attention_needed')).toBe('alert-circle-outline');

    expect(overallStatusLabel('incomplete')).toBe('분류 불완전');
    expect(overallStatusTone('incomplete')).toBe('info');
    expect(overallStatusIcon('incomplete')).toBe('help-circle-outline');

    expect(overallStatusLabel(undefined)).toBe('분류 불완전');
    expect(overallStatusTone(undefined)).toBe('info');
    expect(overallStatusIcon(undefined)).toBe('help-circle-outline');
  });
});

describe('classification helpers', () => {
  it('maps each classification kind to label and tone', () => {
    expect(classificationLabel('reduce')).toBe('줄이기 권장');
    expect(classificationTone('reduce')).toBe('reduce');

    expect(classificationLabel('keep')).toBe('적정 범위');
    expect(classificationTone('keep')).toBe('keep');

    expect(classificationLabel('consider_adding')).toBe('추가 고려');
    expect(classificationTone('consider_adding')).toBe('info');

    expect(classificationLabel('unclassified')).toBe('미분류');
    expect(classificationTone('unclassified')).toBe('warning');
  });

  it('falls back to "미분류" / warning for unknown kinds', () => {
    expect(classificationLabel('mystery_kind')).toBe('미분류');
    expect(classificationTone('mystery_kind')).toBe('warning');
  });
});

describe('reasonLabel — every backend reason_code maps to a non-empty Korean phrase', () => {
  const REASON_CODES: AnalysisClassificationItem['reason_code'][] = [
    'WITHIN_RANGE',
    'ABOVE_UPPER_LIMIT',
    'BELOW_REFERENCE_INTAKE',
    'DUPLICATE_NUTRIENT',
    'UNMATCHED_CATALOG',
    'MISSING_QUANTITY',
  ];

  it.each(REASON_CODES)('%s maps to a non-empty label', (code) => {
    const label = reasonLabel(code);
    expect(label).toBeTruthy();
    expect(label.length).toBeGreaterThan(2);
  });

  it('keeps the duplicate / over-limit phrasing aligned with the decision summary', () => {
    expect(reasonLabel('DUPLICATE_NUTRIENT')).toBe('현재 스택과 중복됩니다');
    expect(reasonLabel('ABOVE_UPPER_LIMIT')).toBe('권장 상한치를 초과합니다');
  });
});

describe('buildDecisionSummary — medical-safe copy across all 5 branches', () => {
  it('branch 1: incomplete status forces the missing/unmatched messaging', () => {
    const summary = buildDecisionSummary('incomplete', false, false, false);
    expect(summary).toMatch(/분류하지 못했습니다/);
    expect(summary).toMatch(/라벨 원문을 직접 확인/);
  });

  it('branch 1: missing/unmatched flag overrides on_track status', () => {
    const summary = buildDecisionSummary('on_track', false, false, true);
    expect(summary).toMatch(/분류하지 못했습니다/);
  });

  it('branch 2: duplicate AND over-limit recommends 전문가 상담', () => {
    const summary = buildDecisionSummary('attention_needed', true, true, false);
    expect(summary).toMatch(/중복과 상한치 초과/);
    expect(summary).toMatch(/전문가 상담을 권장/);
  });

  it('branch 3: over-limit only flags caution and 전문가 상담', () => {
    const summary = buildDecisionSummary('attention_needed', false, true, false);
    expect(summary).toMatch(/권장 상한치를 초과/);
    expect(summary).toMatch(/주의가 필요/);
  });

  it('branch 4: duplicate-only asks the user to review the existing stack', () => {
    const summary = buildDecisionSummary('attention_needed', true, false, false);
    expect(summary).toMatch(/현재 스택과 겹치는 성분/);
    expect(summary).toMatch(/기존 제품과의 조합을 확인/);
  });

  it('branch 5 default: safe-to-add language with no caution wording', () => {
    const summary = buildDecisionSummary('on_track', false, false, false);
    expect(summary).toMatch(/스택에 잘 맞습니다/);
    // The safe-to-add path must NOT include the caution markers
    expect(summary).not.toMatch(/주의/);
    expect(summary).not.toMatch(/전문가/);
  });

  it('precedence: missing/unmatched outranks duplicate+over-limit', () => {
    const summary = buildDecisionSummary('attention_needed', true, true, true);
    // The most-cautious branch (incomplete classification) should win.
    expect(summary).toMatch(/분류하지 못했습니다/);
  });
});
