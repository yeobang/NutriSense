/**
 * Recovery display mapping — engine codes → Korean user-facing copy.
 *
 * CLAUDE.md rule: deterministic-analyzer codes are INPUTS, not the answer.
 * The home tab and any future recovery surface render the label, the
 * uncertainty caveat, and the suggested focus areas — never the raw status
 * string or fake 0-100 scores.
 *
 * Pure functions only — kept here so screens stay typo-free and tests can
 * lock the copy.
 */
import type {
  RecoverySummaryBody,
} from './backend-api';

export type RecoveryStatus = RecoverySummaryBody['recovery_status'];
export type UncertaintyLevel = RecoverySummaryBody['uncertainty_level'];

export interface RecoveryStatusDisplay {
  /** Short Korean label shown in place of "82". */
  label: string;
  /** Sub-line shown under the label (was "+6 from yesterday"). */
  sub: string;
  /** Visual accent — 'positive' | 'neutral' | 'caution' | 'muted'. */
  accent: 'positive' | 'neutral' | 'caution' | 'muted';
}

export function getRecoveryStatusDisplay(
  status: RecoveryStatus | null | undefined,
): RecoveryStatusDisplay {
  switch (status) {
    case 'fresh':
      return { label: '프레시', sub: '오늘은 회복이 잘 됐어요', accent: 'positive' };
    case 'balanced':
      return { label: '균형', sub: '평소와 비슷한 컨디션입니다', accent: 'neutral' };
    case 'strained':
      return { label: '부담', sub: '회복이 부족해 보입니다', accent: 'caution' };
    case 'insufficient_data':
      return { label: '데이터 부족', sub: '며칠 더 동기화하면 보입니다', accent: 'muted' };
    case null:
    case undefined:
      return { label: '데이터 없음', sub: 'Apple Health 동기화 후 확인하세요', accent: 'muted' };
    default:
      return { label: '데이터 없음', sub: '상태를 읽을 수 없습니다', accent: 'muted' };
  }
}

export function getUncertaintyTag(
  level: UncertaintyLevel | null | undefined,
): string | null {
  switch (level) {
    case 'low':
      return null;
    case 'medium':
      return '참고용';
    case 'high':
      return '신뢰도 낮음';
    default:
      return null;
  }
}
