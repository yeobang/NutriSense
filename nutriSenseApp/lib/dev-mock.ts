/**
 * Dev-mode mock fallbacks for the home tab and downstream surfaces.
 *
 * CLAUDE.md "never show fabricated numbers" rule still applies — anywhere
 * this data renders, the UI MUST also surface a "데모" indicator so users
 * (and we, looking at screenshots) can never confuse it with the real
 * Apple-Health-driven read.
 *
 * Why this exists: the home tab is wearable-first, but in development the
 * HealthKit dev build (B010) is not yet shipped, so the hooks return null
 * forever and the screen looks empty / broken. Falling back to this fixture
 * in __DEV__ keeps the design path visible while we iterate UI.
 *
 * Shape matches lib/backend-api.ts exactly so swapping back to live data
 * is a one-line change at the call site.
 */
import type {
  RecoverySummaryBody,
} from './backend-api';

export const DEMO_RECOVERY_SUMMARY: RecoverySummaryBody = {
  id: 'demo-summary',
  user_id: 'demo-user',
  as_of: new Date().toISOString().slice(0, 10),
  recovery_status: 'strained',
  uncertainty_level: 'medium',
  caution_signals: [
    {
      code: 'HRV_DECREASED',
      severity: 'caution',
      field: 'hrv_sdnn_ms',
      observed: 38,
      baseline: 52,
      delta_pct: -27,
    },
    {
      code: 'RHR_ELEVATED',
      severity: 'caution',
      field: 'resting_hr_bpm',
      observed: 67,
      baseline: 61,
      delta_pct: 9.8,
    },
    {
      code: 'TRAINING_LOAD_HIGH',
      severity: 'info',
      field: 'training_load_7d',
      observed: 0.78,
      baseline: 0.55,
      delta_pct: 41.8,
    },
  ],
  suggested_focus_areas: ['sleep', 'training_volume', 'hydration'],
  subjective_state_alignment: 'aligned',
  missing_data_warnings: [],
  // Required after the merge — engine adds this field (1.1.0).
  suggested_evidence_topics: ['elevated_resting_hr', 'low_hrv'],
  rules_version: 'recovery-1.0.0',
  created_at: new Date().toISOString(),
};

export interface DemoSignalValues {
  sleep_today_hours: number;
  sleep_baseline_hours: number;
  hrv_today_ms: number;
  hrv_baseline_ms: number;
  rhr_today_bpm: number;
  rhr_baseline_bpm: number;
}

export const DEMO_SIGNAL_VALUES: DemoSignalValues = {
  sleep_today_hours: 6.5,
  sleep_baseline_hours: 7.2,
  hrv_today_ms: 38,
  hrv_baseline_ms: 52,
  rhr_today_bpm: 67,
  rhr_baseline_bpm: 61,
};

/**
 * Demo supplement logs shaped like what useSupplementLogs returns. The
 * type is intentionally loose (`any` at the row level) because the hook's
 * full Tables<'supplement_logs'> shape carries fields we don't need to
 * mock (timestamps, foreign keys, ocr_session_id, etc.).
 */
export const DEMO_SUPPLEMENT_LOGS = [
  {
    id: 'demo-log-1',
    user_id: 'demo-user',
    name: '오메가3 1300mg',
    source: 'ocr',
    frequency: 'daily',
    nutrient_entries: [
      { id: 'demo-ne-1a', name: 'EPA', quantity: 650, unit: 'mg' },
      { id: 'demo-ne-1b', name: 'DHA', quantity: 450, unit: 'mg' },
    ],
  },
  {
    id: 'demo-log-2',
    user_id: 'demo-user',
    name: '마그네슘 비스글리시네이트',
    source: 'manual',
    frequency: 'daily',
    nutrient_entries: [
      { id: 'demo-ne-2a', name: 'Magnesium', quantity: 200, unit: 'mg' },
    ],
  },
  {
    id: 'demo-log-3',
    user_id: 'demo-user',
    name: '센트룸 종합비타민',
    source: 'ocr',
    frequency: 'daily',
    nutrient_entries: [
      { id: 'demo-ne-3a', name: 'Magnesium', quantity: 180, unit: 'mg' },
      { id: 'demo-ne-3b', name: 'Vitamin D3', quantity: 1000, unit: 'IU' },
      { id: 'demo-ne-3c', name: 'Iron', quantity: 18, unit: 'mg' },
    ],
  },
] as const;

/**
 * Whether to surface demo data when the live hooks return empty.
 *
 * Now an EXPLICIT opt-in via the same env switch the recovery-fixture
 * uses: `EXPO_PUBLIC_USE_HEALTH_FIXTURE=1` in `.env.local`. Earlier this
 * helper returned true on every dev build, which meant a user with real
 * seeded wearable data still saw demo supplements + a demo recovery hero
 * (because their `recovery_summaries` row for today wasn't created yet
 * and their `supplement_logs` was empty). One switch covers both surfaces
 * so iterating UI vs. inspecting real data is a clean toggle.
 *
 * Off in production. Off inside Jest workers (JEST_WORKER_ID is set on
 * every worker) so screen tests still exercise the empty / loading
 * branches without the fixture clobbering their `mockLogs = []` setup,
 * even if a developer ran the suite with the env var set.
 */
export function shouldUseDemoFallback(): boolean {
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID != null) {
    return false;
  }
  if (typeof process === 'undefined' || !process.env) {
    return false;
  }
  return (
    process.env.EXPO_PUBLIC_USE_HEALTH_FIXTURE === '1' &&
    typeof __DEV__ !== 'undefined' &&
    __DEV__
  );
}
