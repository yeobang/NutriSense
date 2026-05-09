/**
 * Fixture-driven dev mode for the wearable recovery path.
 *
 * Why: B010 (native HealthKit dev build) is still blocked. We don't want UI
 * development on the daily-read card to wait on EAS infra setup, and we want
 * a deterministic demo path for stakeholders.
 *
 * How: when `EXPO_PUBLIC_USE_HEALTH_FIXTURE=1` is set in `.env.local`, the
 * `useRecoveryToday` hook returns this synthetic payload instead of hitting
 * the backend. The fixture is a "strained day" so the UI exercises every
 * variant (caution signals, focus areas, evidence cards, alignment).
 *
 * The shape MUST mirror `RecoveryTodayResponse` from `lib/backend-api.ts`.
 * If the API contract drifts, update this file in the same PR.
 */
import type { RecoveryTodayResponse } from './backend-api';

export function isFixtureModeEnabled(): boolean {
  return process.env.EXPO_PUBLIC_USE_HEALTH_FIXTURE === '1';
}

/**
 * Fully populated daily-read response covering a worst-case "strained" day.
 * Used by the dev-mode hook + by jest tests as a known-shape input.
 */
export function devModeRecoveryFixture(): RecoveryTodayResponse {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  return {
    summary: {
      id: 'fixture-recovery-summary',
      user_id: 'fixture-user',
      as_of: today,
      recovery_status: 'strained',
      uncertainty_level: 'medium',
      caution_signals: [
        { code: 'RHR_HIGHLY_ELEVATED', delta_pct: 12.4, severity: 'caution' },
        { code: 'HRV_HIGHLY_DECREASED', delta_pct: -32.1, severity: 'caution' },
        { code: 'SLEEP_DEFICIT', delta_hours: -1.4, severity: 'caution' },
        { code: 'LOW_DEEP_SLEEP', delta_hours: -0.6, severity: 'caution' },
      ],
      suggested_focus_areas: [
        'sleep',
        'hydration',
        'training_intensity',
        'stack_review',
        'professional_review_if_persistent',
      ],
      subjective_state_alignment: 'consistent',
      missing_data_warnings: ['respiration_rate'],
      suggested_evidence_topics: [
        'elevated_resting_hr',
        'low_hrv',
        'insufficient_sleep',
        'caffeine_and_sleep',
        'magnesium_and_sleep',
        'alcohol_and_sleep',
      ],
      rules_version: 'recovery-1.1.0',
      created_at: new Date().toISOString(),
    },
    as_of: today,
    stack_insights: [
      {
        topic: 'magnesium_and_sleep',
        supplement_log_id: 'fixture-log-magnesium',
        supplement_name: '마그네슘 글리시네이트 200mg',
        matched_nutrient_name: '마그네슘 글리시네이트',
        current_quantity: 200,
        current_unit: 'mg',
        evidence_card_id: 'card-magnesium-sleep',
        evidence_claim:
          '마그네슘 글리시네이트 200~400mg은 일부 RCT에서 깊은 수면 시간 증가와 연관됩니다.',
      },
    ],
    evidence_cards: [
      {
        id: 'card-low-hrv',
        topic: 'low_hrv',
        claim: 'HRV가 평소보다 낮을 때는 회복이 부족하거나 스트레스가 높은 신호일 수 있어요.',
        evidence_level: 'moderate',
        source_type: 'expert_summary',
        supplement_note: null,
        related_metrics: ['hrv_sdnn_ms'],
        recommended_response: ['review_sleep', 'review_training_intensity'],
      },
      {
        id: 'card-magnesium-sleep',
        topic: 'magnesium_and_sleep',
        claim:
          '마그네슘 글리시네이트 200~400mg은 일부 RCT에서 깊은 수면 시간 증가와 연관됩니다. 효과는 개인차가 큽니다.',
        evidence_level: 'moderate',
        source_type: 'peer_reviewed_paper',
        supplement_note: '신장질환 또는 이뇨제 복용 시 약사·의사 상담 권장.',
        related_metrics: ['deep_sleep_hours'],
        recommended_response: ['consult_pharmacist'],
      },
      {
        id: 'card-elevated-rhr',
        topic: 'elevated_resting_hr',
        claim: '안정시 심박이 평소보다 높으면 수분 부족이나 회복 부족 신호일 수 있어요.',
        evidence_level: 'low',
        source_type: 'expert_summary',
        supplement_note: null,
        related_metrics: ['resting_hr_bpm'],
        recommended_response: ['review_hydration'],
      },
    ],
  };
}
