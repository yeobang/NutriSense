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
  RecoveryCautionSignal,
  RecoverySummaryBody,
} from './backend-api';

export type RecoveryStatus = RecoverySummaryBody['recovery_status'];
export type UncertaintyLevel = RecoverySummaryBody['uncertainty_level'];

const SEVERITY_RANK: Record<RecoveryCautionSignal['severity'], number> = {
  high: 3,
  caution: 2,
  info: 1,
};

/**
 * Pick the single most important caution signal: highest severity first,
 * then largest absolute delta. Returns null when there are no signals so
 * the hero falls back to the generic recovery_status sub copy.
 */
export function pickPrimaryCautionSignal(
  signals: RecoveryCautionSignal[] | null | undefined,
): RecoveryCautionSignal | null {
  if (!signals || signals.length === 0) return null;
  const sorted = [...signals].sort((a, b) => {
    const sa = SEVERITY_RANK[a.severity] ?? 0;
    const sb = SEVERITY_RANK[b.severity] ?? 0;
    if (sa !== sb) return sb - sa;
    return Math.abs(b.delta_pct ?? 0) - Math.abs(a.delta_pct ?? 0);
  });
  return sorted[0];
}

/**
 * Format a caution signal as a one-line Korean sentence for the hero.
 * Pure function — keeps copy out of the home tab body. Returns null when
 * the signal doesn't carry enough numeric context to render specifically
 * (CLAUDE.md "never show fabricated numbers" rule — better to hide than
 * to invent context).
 */
export function formatCautionSignalKo(
  signal: RecoveryCautionSignal | null | undefined,
): string | null {
  if (!signal) return null;
  const pct = signal.delta_pct;
  switch (signal.code) {
    case 'HRV_DECREASED':
      return pct != null
        ? `심박변이도가 평소보다 ${Math.abs(pct).toFixed(0)}% 낮음`
        : null;
    case 'HRV_INCREASED':
      return pct != null
        ? `심박변이도가 평소보다 ${Math.abs(pct).toFixed(0)}% 높음`
        : null;
    case 'RHR_ELEVATED':
      return pct != null
        ? `안정시 심박수가 평소보다 ${Math.abs(pct).toFixed(0)}% 높음`
        : null;
    case 'SLEEP_DEFICIT':
      return pct != null
        ? `수면 시간이 평소보다 ${Math.abs(pct).toFixed(0)}% 부족`
        : '어제 수면 부족';
    case 'TRAINING_LOAD_HIGH':
      return pct != null
        ? `최근 7일 운동 부하가 평소보다 ${Math.abs(pct).toFixed(0)}% 높음`
        : '최근 운동 부하 증가';
    case 'RESPIRATION_ELEVATED':
      return '호흡수가 평소보다 높음';
    default:
      return null;
  }
}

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
