import { enrichmentSuggestions } from '@/lib/enrichment-suggestions';

describe('enrichmentSuggestions', () => {
  it('returns nothing when no signals are missing', () => {
    expect(enrichmentSuggestions([])).toEqual([]);
    expect(enrichmentSuggestions(undefined)).toEqual([]);
    expect(enrichmentSuggestions(null)).toEqual([]);
  });

  it('maps missing enhancing signals to suggestions in priority order', () => {
    const out = enrichmentSuggestions(['respiration_rate', 'sleep_hours']);
    // sleep first regardless of input order
    expect(out.map((s) => s.signal)).toEqual(['sleep_hours', 'respiration_rate']);
    expect(out[0].title.length).toBeGreaterThan(0);
    expect(out[0].message.length).toBeGreaterThan(0);
  });

  it('ignores core signals (resting_hr_bpm / hrv_sdnn_ms) — not enrichment', () => {
    const out = enrichmentSuggestions(['resting_hr_bpm', 'hrv_sdnn_ms', 'sleep_hours']);
    expect(out.map((s) => s.signal)).toEqual(['sleep_hours']);
  });
});
