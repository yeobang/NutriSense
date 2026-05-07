/**
 * Pure helpers extracted from `app/result-summary.tsx`.
 *
 * These functions decide every piece of user-visible safety copy on the
 * today's-read surface — the decision-summary paragraph (5 branches), the
 * status badge tone, and the reason-code → Korean label mapping. Drift in
 * any of them changes what the user reads about their stack, so they live
 * here as a unit-testable module rather than embedded in a 970-line screen.
 *
 * The screen imports these directly; behavior is unchanged by the
 * extraction.
 */
import type { AnalysisClassificationItem } from '@/lib/backend-api';

/**
 * Backend's overall_status union plus undefined (used while preview is
 * loading). Widened to `string | undefined` so the screen can pass loosely
 * typed prop values without a cast — unknown strings fall through the
 * default branch in each helper, matching the original inline behavior.
 */
export type OverallStatus = string | undefined;

export type ClassificationKind =
  | 'reduce'
  | 'keep'
  | 'consider_adding'
  | 'unclassified'
  | string;

/**
 * Parse a free-text quantity field into a finite number or null.
 *
 * Returning null lets the analyzer mark the row as `MISSING_QUANTITY`.
 */
export function parseQuantity(value: string): number | null {
  const parsed = parseFloat(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Sort classifications so the user sees rows that need action first.
 * Order: reduce → unclassified → consider_adding → keep.
 */
export function sortByPriority(
  items: AnalysisClassificationItem[],
): AnalysisClassificationItem[] {
  const order: Record<string, number> = {
    reduce: 0,
    unclassified: 1,
    consider_adding: 2,
    keep: 3,
  };
  return [...items].sort(
    (a, b) => (order[a.classification] ?? 2) - (order[b.classification] ?? 2),
  );
}

/**
 * Sticky-bar primary CTA label.
 *
 * `attention_needed` → "확인 후 저장" so the user is reminded to read the
 * caution section before persisting. Otherwise plain "저장".
 */
export function buildPrimaryLabel(
  overallStatus: OverallStatus,
  isSaving: boolean,
): string {
  if (isSaving) return '저장 중...';
  if (overallStatus === 'attention_needed') return '확인 후 저장';
  return '저장';
}

export function overallStatusLabel(status: OverallStatus): string {
  if (status === 'on_track') return '복용 가능';
  if (status === 'attention_needed') return '주의 필요';
  return '분류 불완전';
}

export function overallStatusTone(status: OverallStatus): 'keep' | 'warning' | 'info' {
  if (status === 'on_track') return 'keep';
  if (status === 'attention_needed') return 'warning';
  return 'info';
}

export function overallStatusIcon(
  status: OverallStatus,
): 'checkmark-circle-outline' | 'alert-circle-outline' | 'help-circle-outline' {
  if (status === 'on_track') return 'checkmark-circle-outline';
  if (status === 'attention_needed') return 'alert-circle-outline';
  return 'help-circle-outline';
}

export function classificationLabel(classification: ClassificationKind): string {
  switch (classification) {
    case 'reduce':
      return '줄이기 권장';
    case 'keep':
      return '적정 범위';
    case 'consider_adding':
      return '추가 고려';
    default:
      return '미분류';
  }
}

export function classificationTone(
  classification: ClassificationKind,
): 'reduce' | 'keep' | 'info' | 'warning' {
  switch (classification) {
    case 'reduce':
      return 'reduce';
    case 'keep':
      return 'keep';
    case 'consider_adding':
      return 'info';
    default:
      return 'warning';
  }
}

export function reasonLabel(
  reasonCode: AnalysisClassificationItem['reason_code'],
): string {
  switch (reasonCode) {
    case 'DUPLICATE_NUTRIENT':
      return '현재 스택과 중복됩니다';
    case 'ABOVE_UPPER_LIMIT':
      return '권장 상한치를 초과합니다';
    case 'BELOW_REFERENCE_INTAKE':
      return '권장 섭취량보다 낮습니다';
    case 'MISSING_QUANTITY':
      return '수량 정보가 없어 확인이 필요합니다';
    case 'UNMATCHED_CATALOG':
      return '표준 성분으로 매칭되지 않았습니다';
    case 'WITHIN_RANGE':
      return '권장 범위 안에 있습니다';
  }
}

/**
 * Build the Korean decision-summary paragraph the user sees in the hero.
 *
 * Branch precedence (most-cautious first):
 *   1. incomplete OR missing/unmatched ingredients → cannot fully classify
 *   2. duplicate AND over-upper-limit → strongest caution
 *   3. over-upper-limit only → caution
 *   4. duplicate only → review
 *   5. default (on_track) → safe-to-add language
 *
 * Returns medical-safe Korean copy. Never claims diagnostic outcome; always
 * defers to "전문가 상담" when caution is warranted.
 */
export function buildDecisionSummary(
  overallStatus: OverallStatus,
  hasDuplicate: boolean,
  hasOverLimit: boolean,
  hasMissingOrUnmatched: boolean,
): string {
  if (overallStatus === 'incomplete' || hasMissingOrUnmatched) {
    return '일부 성분을 분류하지 못했습니다. 수량 정보가 없거나 표준 성분과 매칭되지 않은 항목이 있습니다. 라벨 원문을 직접 확인하고 추가 여부를 판단하세요.';
  }
  if (hasDuplicate && hasOverLimit) {
    return '중복과 상한치 초과 성분이 모두 발견됐습니다. 기존 스택과 함께 복용할 경우 총 섭취량이 크게 늘어날 수 있습니다. 추가 전 전문가 상담을 권장합니다.';
  }
  if (hasOverLimit) {
    return '일부 성분이 권장 상한치를 초과합니다. 단독으로도 기준을 넘기 때문에 주의가 필요합니다. 추가 전 전문가와 상담하거나 다른 제품을 검토하세요.';
  }
  if (hasDuplicate) {
    return '현재 스택과 겹치는 성분이 있습니다. 중복 복용 시 해당 성분의 총 섭취량이 늘어납니다. 기존 제품과의 조합을 확인한 뒤 추가 여부를 결정하세요.';
  }
  return '이 제품은 현재 스택에 잘 맞습니다. 중복되거나 상한치를 초과하는 성분이 없습니다. 지금 바로 스택에 추가해도 무리가 없습니다.';
}
