/**
 * Enrichment suggestions — "having this data would make your read better".
 *
 * Maps the recovery engine's `missing_data_warnings` (enhancing signals that
 * weren't available) to conservative, non-medical nudges. The engine no longer
 * errors when an enhancing signal is missing (see
 * docs/product/recovery-dashboard-design.md); instead the client invites the
 * user to add it. Core-signal codes (resting_hr_bpm / hrv_sdnn_ms) are not in
 * this map and are intentionally ignored here — their absence is handled by the
 * insufficient-data empty state, not an enrichment nudge.
 *
 * Copy follows safety-copy-review: "~할 수 있어요" framing, no medical claims,
 * no promise that adding data changes any health outcome.
 */
export interface EnrichmentSuggestion {
  signal: string;
  icon: string;
  title: string;
  message: string;
}

const SUGGESTIONS: Record<string, Omit<EnrichmentSuggestion, 'signal'>> = {
  sleep_hours: {
    icon: 'moon-outline',
    title: '수면 데이터를 더하면 더 정확해져요',
    message: 'Apple Watch를 착용하고 주무시면 수면을 반영한 회복 리딩을 받아볼 수 있어요.',
  },
  training_load_7d: {
    icon: 'barbell-outline',
    title: '운동 기록을 연결해 보세요',
    message: '운동이 기록되면 훈련 부하를 함께 고려한 회복 리딩을 받아볼 수 있어요.',
  },
  respiration_rate: {
    icon: 'pulse-outline',
    title: '호흡 데이터가 있으면 더 풍부해져요',
    message: '호흡수가 더해지면 회복 상태를 조금 더 자세히 살펴볼 수 있어요.',
  },
};

// Display priority — sleep first (strongest enhancing signal).
const ORDER = ['sleep_hours', 'training_load_7d', 'respiration_rate'];

export function enrichmentSuggestions(
  missing: string[] | undefined | null,
): EnrichmentSuggestion[] {
  if (!missing || missing.length === 0) return [];
  return ORDER.filter((s) => missing.includes(s)).map((signal) => ({
    signal,
    ...SUGGESTIONS[signal],
  }));
}
