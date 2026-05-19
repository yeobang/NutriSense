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
    headline: '고강도 훈련 가능해요',
    detail: '심박 여유가 충분하고 회복 신호가 정상이에요. 인터벌·템포런에 적합한 컨디션입니다.',
    toneToken: 'success',
  },
  balanced: {
    headline: '가볍게 운동하세요',
    detail: '회복 신호 일부가 평소와 달라요. 저강도 조깅이나 스트레칭이 적절해 보입니다.',
    toneToken: 'warning',
  },
  strained: {
    headline: '회복을 우선하세요',
    detail: '심박 여유가 좁아졌어요. 쉬거나 가벼운 활동으로 회복을 먼저 채우는 게 좋겠어요.',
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
  // 기존 회복 신호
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
  // P1 — 심박 여유 및 피트니스 신호
  CARDIAC_RESERVE_NARROW: '심박 여유가 좁아졌어요 (안정시 심박↑ · 역치 간격 축소)',
  CARDIAC_RESERVE_WIDENING: '심박 여유가 넓어지고 있어요 (적응 중)',
  PA_HR_IMPROVING: '러닝 효율이 향상되고 있어요 (같은 심박, 더 빠른 페이스)',
  PA_HR_STALLED: '러닝 효율이 정체 중이에요',
  PA_HR_DEGRADING: '러닝 효율이 떨어지고 있어요',
  HRR_IMPROVING: '운동 후 심박 회복이 빨라지고 있어요',
  HRR_STALLED: '운동 후 심박 회복이 정체 중이에요',
  HRR_DECREASED: '운동 후 심박 회복이 느려졌어요',
  VO2MAX_IMPROVING: '유산소 능력이 향상되고 있어요',
  VO2MAX_PLATEAU: '유산소 능력이 정체 중이에요',
  TRAINING_BLOCK_EFFECTIVE: '이번 훈련 블록이 효과적이에요',
  LT_HR_IMPROVING: '역치 심박이 상승 중이에요 (지구력 향상)',
  LT_HR_STALLED: '역치 심박이 정체 중이에요',
  CARDIAC_DRIFT_REDUCED: '장거리 후반 심박 증가가 줄어들고 있어요',
  CARDIAC_DRIFT_HIGH: '장거리 후반 심박 증가가 커요',
  OVERTRAINING_RISK: '여러 신호가 과훈련 가능성을 보이고 있어요',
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

/**
 * Long-form explanation for a caution signal — what the engine saw and what
 * it might mean in plain Korean. Surfaced when the user taps a CautionPill.
 *
 * Tone rules (CLAUDE.md safety copy):
 *   - never tell the user to start / stop a supplement or medication
 *   - frame findings as "may", "consider reviewing", "참고용"
 *   - quote the delta verbatim — specificity over prescription
 */
export function explainCautionSignalKo(
  signal: RecoveryCautionSignal | null | undefined,
): string | null {
  if (!signal) return null;
  const pct = signal.delta_pct;
  const pctText = pct != null ? `${Math.abs(pct).toFixed(0)}%` : null;
  switch (signal.code) {
    case 'HRV_DECREASED':
    case 'HRV_DOWNTREND':
    case 'HRV_STRONG_DOWNTREND':
      return (
        (pctText
          ? `심박변이도(HRV)가 본인 평소 범위보다 ${pctText} 낮은 상태예요. `
          : '심박변이도가 평소보다 낮은 상태예요. ') +
        '자율신경 회복이 약해진 신호일 수 있고, 능동적 운동가에게는 누적된 트레이닝 부하·수면 부족·수분 부족·과한 카페인 중 하나가 흔한 요인이에요. ' +
        '수면 시간과 수분 섭취를 먼저 점검하고, 며칠 지나도 회복되지 않으면 운동 강도를 조절해보세요.\n\n참고용입니다.'
      );
    case 'HRV_INCREASED':
      return (
        (pctText
          ? `심박변이도가 평소보다 ${pctText} 높은 상태예요. `
          : '심박변이도가 평소보다 높은 상태예요. ') +
        '회복이 잘 됐다는 신호일 가능성이 큽니다.\n\n참고용입니다.'
      );
    case 'RHR_ELEVATED':
    case 'RHR_HIGHLY_ELEVATED':
    case 'RHR_UPTREND':
    case 'RHR_STRONG_UPTREND':
      return (
        (pctText
          ? `안정시 심박수가 본인 평소 범위보다 ${pctText} 높아요. `
          : '안정시 심박수가 평소보다 높아요. ') +
        '회복 부담, 가벼운 탈수, 수면 부족, 또는 컨디션 변화에서 흔히 나타납니다. ' +
        '수분·수면을 먼저 점검하고, 지속되면 전문가와 상의해보세요.\n\n참고용입니다.'
      );
    case 'SLEEP_DEFICIT':
    case 'SLEEP_SEVERE_DEFICIT':
      return (
        (pctText
          ? `수면 시간이 본인 평소보다 ${pctText} 적었어요. `
          : '어제 수면이 평소보다 부족했어요. ') +
        '오늘은 강도 높은 트레이닝 대신 가벼운 활동 + 일찍 잠자리에 드는 걸 고려해보세요.\n\n참고용입니다.'
      );
    case 'TRAINING_LOAD_HIGH':
    case 'TRAINING_LOAD_SPIKE':
    case 'TRAINING_LOAD_SURGE':
      return (
        (pctText
          ? `최근 7일 운동 부하가 평소보다 ${pctText} 높아요. `
          : '최근 7일 운동 부하가 평소보다 높아요. ') +
        '능동적 운동가에게 정상적인 한 주일 수 있지만, 회복 신호(HRV·수면·심박)와 함께 보면 부담이 누적된 상태일 수 있습니다. ' +
        '하루 정도 회복일을 두는 걸 검토해보세요.\n\n참고용입니다.'
      );
    case 'RESPIRATION_ELEVATED':
      return (
        '호흡수가 평소보다 높아요. 컨디션 변화, 발열 초기, 트레이닝 부하 누적 등에서 흔히 나타납니다. ' +
        '몸 상태를 점검해보고, 호흡 곤란 등 다른 증상이 있으면 전문가와 상의하세요.\n\n참고용입니다.'
      );
    case 'LOW_DEEP_SLEEP':
    case 'LOW_DEEP_SLEEP_SEVERE':
      return (
        '깊은 수면이 평소보다 부족했어요. 카페인·알코올·취침 직전 활동을 점검해보세요.\n\n참고용입니다.'
      );
    case 'LOW_REM_SLEEP':
      return (
        'REM 수면이 평소보다 부족했어요. 일정한 취침 시간과 취침 전 스크린 사용을 점검해보세요.\n\n참고용입니다.'
      );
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
      return { label: '고강도 가능', sub: '심박 여유 충분 · 회복 신호 정상', accent: 'positive' };
    case 'balanced':
      return { label: '가볍게', sub: '저강도 운동이 적절해 보입니다', accent: 'neutral' };
    case 'strained':
      return { label: '회복 우선', sub: '심박 여유 좁아짐 · 휴식 권장', accent: 'caution' };
    case 'insufficient_data':
      return { label: '데이터 부족', sub: '며칠 더 동기화하면 보입니다', accent: 'muted' };
    case null:
    case undefined:
      return { label: '데이터 없음', sub: 'Apple Health 동기화 후 확인하세요', accent: 'muted' };
    default:
      return { label: '데이터 없음', sub: '상태를 읽을 수 없습니다', accent: 'muted' };
  }
}

/**
 * Help blob for a wearable signal — what it is, what unit, what time window
 * the displayed value covers, what "평소" (baseline) means here. Surfaced
 * when the user taps a SignalCard on the home tab.
 *
 * The strings are intentionally short — Alert UI on iOS truncates long
 * bodies. Each ends with the safety disclaimer line.
 */
export type SignalKind = 'sleep' | 'hrv' | 'rhr';

export interface SignalHelp {
  /** Full name shown as the Alert title. */
  name: string;
  /** Multi-line body shown inside the Alert. */
  body: string;
  /** Tiny line shown UNDER the value on the SignalCard itself. */
  windowHint: string;
}

const SIGNAL_HELP: Record<SignalKind, SignalHelp> = {
  sleep: {
    name: '수면 시간',
    body:
      '어젯밤 잠든 시간(분 단위)이에요. Apple Watch / iPhone이 자동으로 측정한 값을 그대로 보여드립니다.\n\n' +
      '"평소"는 본인의 최근 28일 중앙값(p50)이에요. 일주일 단위 평균이 아니라 본인 자기 기준입니다.\n\n참고용입니다.',
    windowHint: '어젯밤',
  },
  hrv: {
    name: '심박변이도 (HRV)',
    body:
      '심장 박동 사이 간격이 얼마나 변화하는지를 본 값이에요. 단위는 밀리초(ms). 높을수록 자율신경이 잘 회복돼 있다는 신호로 봅니다.\n\n' +
      '표시된 값은 오늘(또는 어제 밤 수면 중) 측정값이고, "평소"는 본인의 최근 28일 중앙값(p50)입니다.\n\n참고용입니다.',
    windowHint: '오늘 측정값',
  },
  rhr: {
    name: '안정시 심박수 (RHR)',
    body:
      '쉬고 있을 때(주로 잠든 동안 또는 가만히 앉아있을 때)의 분당 심장 박동 수예요. 단위는 bpm.\n\n' +
      '낮을수록 회복 상태가 좋다고 봅니다. "평소"는 본인 최근 28일 중앙값(p50)이에요.\n\n참고용입니다.',
    windowHint: '오늘 측정값',
  },
};

export function getSignalHelp(kind: SignalKind): SignalHelp {
  return SIGNAL_HELP[kind];
}

/**
 * What the recovery-status word actually means. Tapped from the hero so the
 * user can find out why "부담" is shown.
 */
export interface RecoveryStatusHelp {
  title: string;
  body: string;
}

const STATUS_HELP: Record<string, RecoveryStatusHelp> = {
  fresh: {
    title: '고강도 가능 — 오늘 훈련 판단',
    body:
      '안정시 심박(수면 심박)이 낮고, 역치 심박과의 간격(심박 여유)이 충분해요. ' +
      'HRV와 수면 신호도 본인 평소 범위 안에 있어요. ' +
      '인터벌·템포런 같은 고강도 훈련에 적합한 컨디션으로 보입니다.\n\n참고용입니다.',
  },
  balanced: {
    title: '가볍게 — 오늘 훈련 판단',
    body:
      '회복 신호 일부가 평소와 살짝 달라요. 심박 여유가 약간 줄었거나 HRV가 소폭 낮은 수준이에요. ' +
      '저강도 조깅(Z1–Z2)이나 스트레칭 정도가 적절해 보입니다. ' +
      '무리하면 내일 회복이 더 길어질 수 있어요.\n\n참고용입니다.',
  },
  strained: {
    title: '회복 우선 — 오늘 훈련 판단',
    body:
      '안정시 심박이 올라가거나 HRV가 낮아져 심박 여유(안정시 심박 ↔ 역치 심박 간격)가 좁아졌어요. ' +
      '여러 신호가 동시에 평소 범위를 벗어날수록 과훈련·컨디션 저하 가능성이 높아집니다. ' +
      '오늘은 강도 높은 훈련보다 충분한 수면·수분·가벼운 활동이 내일 훈련에 더 도움이 돼요.\n\n참고용입니다.',
  },
  insufficient_data: {
    title: '데이터 부족',
    body:
      '오늘 또는 비교에 필요한 최근 며칠치 수면 / 심박변이도 / 안정시 심박 데이터 중 일부가 비어 있어요. ' +
      '며칠 더 watch를 착용하시면 본인 기준선이 모이면서 정확한 훈련 판단이 가능해집니다.\n\n참고용입니다.',
  },
};

export function getRecoveryStatusHelp(
  status: RecoveryStatus | null | undefined,
): RecoveryStatusHelp {
  if (status && STATUS_HELP[status]) return STATUS_HELP[status];
  return {
    title: '오늘 회복',
    body:
      '본인 wearable 데이터로 회복 상태를 분석한 결과예요. 데이터가 더 모이면 정확도가 올라갑니다.\n\n참고용입니다.',
  };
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
