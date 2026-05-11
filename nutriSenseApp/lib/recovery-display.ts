/**
 * Recovery display — engine codes → Korean user-facing copy.
 *
 * Combines two helper sets that grew in parallel:
 *
 *   1. **Card-style helpers** (statusDisplay / cautionLabel / focusLabel /
 *      stackTopicLabel / alignmentLabel / uncertaintyLabel /
 *      evidenceLevelLabel / sourceTypeLabel / formatDose) — used by
 *      `RecoveryTodayCard` to render the dense all-in-one daily card.
 *
 *   2. **Hero-style helpers** (pickPrimaryCautionSignal / formatCautionSignalKo
 *      / getRecoveryStatusDisplay / getUncertaintyTag) — used by
 *      `RecoveryHero` to render the answer-first home tab hero with a
 *      single primary reason line.
 *
 * The two surfaces target different cognitive loads; both live in the
 * codebase so we can iterate on which one wins in user testing. Keep this
 * file PURE (no React, no backend, no localisation context) so every helper
 * is unit-testable.
 *
 * Per CLAUDE.md medical-safe rule: every status / caution string is framed
 * with uncertainty ("~수 있어요", "참고") and never as a diagnosis. CLAUDE.md
 * "no fabricated numbers" rule: any helper that needs numeric context
 * returns `null` rather than synthesizing a delta.
 */
import type {
  CautionSignal,
  RecoveryStatus,
  RecoveryCautionSignal,
  RecoverySummaryBody,
  SubjectiveAlignment,
  UncertaintyLevel,
} from './backend-api';

// Re-export the status/uncertainty enums so consumers (RecoveryHero,
// SignalCard) can import them from this file — keeps the home-tab side
// independent of backend-api's type names.
export type { RecoveryStatus, UncertaintyLevel } from './backend-api';

// ---------------------------------------------------------------------------
// Status — top-of-card headline
// ---------------------------------------------------------------------------

export interface StatusDisplay {
  /** 1-line headline shown as the big text. */
  headline: string;
  /** Sub-text shown under the headline. */
  detail: string;
  /** Color token (matches Colors. keys). Caller imports Colors and indexes. */
  toneToken: 'success' | 'warning' | 'error' | 'textSecondary';
}

const STATUS_DISPLAY: Record<RecoveryStatus, StatusDisplay> = {
  fresh: {
    headline: '오늘 컨디션은 좋아요',
    detail: '평소 수치 안에 있어 보여요. 오늘도 무리 없이 진행하세요.',
    toneToken: 'success',
  },
  balanced: {
    headline: '오늘은 약간 부담돼요',
    detail: '평소보다 살짝 벗어난 신호가 있어요. 무리하지 않는 선에서 진행하세요.',
    toneToken: 'warning',
  },
  strained: {
    headline: '오늘은 회복이 부족해 보여요',
    detail: '여러 신호가 평소와 달라요. 강도를 줄이고 회복에 집중해 보세요.',
    toneToken: 'error',
  },
  insufficient_data: {
    headline: '데이터가 더 모이면 알려드릴게요',
    detail: '아직 비교할 평소 수치가 부족해요. 계속 연결해 주시면 정확해져요.',
    toneToken: 'textSecondary',
  },
};

export function statusDisplay(status: RecoveryStatus): StatusDisplay {
  return STATUS_DISPLAY[status];
}

// ---------------------------------------------------------------------------
// Caution signal — short Korean phrase per code
// ---------------------------------------------------------------------------

const CAUTION_LABEL: Record<string, string> = {
  RHR_ELEVATED: '안정시 심박이 평소보다 높아요',
  RHR_HIGHLY_ELEVATED: '안정시 심박이 평소보다 많이 높아요',
  HRV_DECREASED: 'HRV가 평소보다 낮아요',
  HRV_HIGHLY_DECREASED: 'HRV가 평소보다 많이 낮아요',
  SLEEP_DEFICIT: '평소보다 수면이 부족해요',
  SLEEP_SEVERE_DEFICIT: '수면 부족이 큽니다',
  TRAINING_LOAD_SPIKE: '훈련량이 평소보다 늘었어요',
  TRAINING_LOAD_SURGE: '훈련량이 평소보다 많이 늘었어요',
  RESPIRATION_ELEVATED: '호흡수가 평소보다 높아요',
  HRV_DOWNTREND: '최근 일주일간 HRV가 낮아지는 추세예요',
  HRV_STRONG_DOWNTREND: '최근 일주일간 HRV가 뚜렷이 낮아지고 있어요',
  RHR_UPTREND: '최근 일주일간 안정시 심박이 오르는 추세예요',
  RHR_STRONG_UPTREND: '최근 일주일간 안정시 심박이 뚜렷이 오르고 있어요',
  LOW_DEEP_SLEEP: '깊은 수면이 평소보다 부족해요',
  LOW_DEEP_SLEEP_SEVERE: '깊은 수면 부족이 큽니다',
  LOW_REM_SLEEP: 'REM 수면이 평소보다 부족해요',
};

/**
 * One-line label for a caution signal.
 * Falls back to the raw code when an unknown code arrives — safer than
 * fabricating an explanation.
 */
export function cautionLabel(signal: CautionSignal): string {
  return CAUTION_LABEL[signal.code] ?? signal.code;
}

/**
 * Optional secondary line: "+12.4%" or "-1.4시간" — only when the signal
 * carries a delta value. Returns empty string otherwise.
 */
export function cautionDeltaLabel(signal: CautionSignal): string {
  if (signal.delta_pct != null) {
    const sign = signal.delta_pct > 0 ? '+' : '';
    return `${sign}${signal.delta_pct.toFixed(1)}%`;
  }
  if (signal.delta_hours != null) {
    const sign = signal.delta_hours > 0 ? '+' : '';
    return `${sign}${signal.delta_hours.toFixed(1)}시간`;
  }
  return '';
}

// ---------------------------------------------------------------------------
// Focus area — chip label
// ---------------------------------------------------------------------------

const FOCUS_LABEL: Record<string, string> = {
  sleep: '수면 점검',
  hydration: '수분 보충',
  training_intensity: '강도 조절',
  training_volume: '운동량 조절',
  stack_review: '영양제 점검',
  professional_review_if_persistent: '지속되면 전문가 상담',
};

export function focusLabel(code: string): string {
  return FOCUS_LABEL[code] ?? code;
}

// ---------------------------------------------------------------------------
// Subjective alignment — small badge
// ---------------------------------------------------------------------------

const ALIGNMENT_LABEL: Record<SubjectiveAlignment, string> = {
  consistent: '몸 상태와 일치해요',
  divergent: '몸 상태와 차이가 있어요',
  neutral: '',
  // Aliases retained for main's earlier vocabulary — same meaning.
  aligned: '몸 상태와 일치해요',
  misaligned: '몸 상태와 차이가 있어요',
  unknown: '',
};

export function alignmentLabel(alignment: SubjectiveAlignment): string {
  return ALIGNMENT_LABEL[alignment];
}

// ---------------------------------------------------------------------------
// Uncertainty level — short framing string
// ---------------------------------------------------------------------------

const UNCERTAINTY_LABEL: Record<UncertaintyLevel, string> = {
  low: '신뢰도 높음',
  medium: '참고용',
  high: '신뢰도 낮음 (데이터 부족)',
};

export function uncertaintyLabel(level: UncertaintyLevel): string {
  return UNCERTAINTY_LABEL[level];
}

// ---------------------------------------------------------------------------
// Evidence card metadata badges
// ---------------------------------------------------------------------------

const EVIDENCE_LEVEL_LABEL: Record<string, string> = {
  low: '근거 약함',
  moderate: '근거 보통',
  high: '근거 강함',
  consensus_guideline: '권위 지침',
};

export function evidenceLevelLabel(level: string): string {
  return EVIDENCE_LEVEL_LABEL[level] ?? level;
}

const SOURCE_TYPE_LABEL: Record<string, string> = {
  peer_reviewed_paper: '동료심사 논문',
  meta_analysis: '메타분석',
  clinical_guideline: '임상 가이드라인',
  regulatory_authority: '공식 기관',
  expert_summary: '전문가 정리',
  internal_curation: '자체 정리',
};

export function sourceTypeLabel(t: string): string {
  return SOURCE_TYPE_LABEL[t] ?? t;
}

/**
 * Mandatory disclaimer per CLAUDE.md medical-safe rule. Surfaced verbatim
 * on every recovery card — never replaced or shortened.
 */
export const RECOVERY_DISCLAIMER =
  '참고용 정보입니다. 진단·처방을 대체하지 않으며, 영양제·약 변경은 전문가와 상담하세요.';

// ---------------------------------------------------------------------------
// Stack-insight topic — short framing string used by the "내 스택 점검" section
// ---------------------------------------------------------------------------

const STACK_TOPIC_LABEL: Record<string, string> = {
  magnesium_and_sleep: '깊은 수면 관련',
  iron_and_endurance: '지구력·산소운반 관련',
  caffeine_and_sleep: '수면 영향 가능',
};

/**
 * Short Korean tag describing why a topic linked the user's stack to today's
 * caution. Falls back to the raw topic so unknown topics don't fabricate copy.
 */
export function stackTopicLabel(topic: string): string {
  return STACK_TOPIC_LABEL[topic] ?? topic;
}

/**
 * "200mg" / "1 g" / etc. Returns empty string when quantity is missing — the
 * UI then shows just the supplement name without a fake number.
 */
export function formatDose(
  quantity: number | null | undefined,
  unit: string | null | undefined,
): string {
  if (quantity == null || !unit) return '';
  // Integer doses render without trailing zeros; decimal-only when needed.
  const q = Number.isInteger(quantity) ? `${quantity}` : `${quantity}`;
  return `${q}${unit}`;
}

// ---------------------------------------------------------------------------
// Hero-style helpers (RecoveryHero — answer-first home tab)
// ---------------------------------------------------------------------------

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
