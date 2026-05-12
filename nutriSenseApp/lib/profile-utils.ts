/**
 * Pure helpers shared by the profile-setup flow.
 *
 * Extracted so the date-validation and free-text-parsing rules can be unit
 * tested without rendering the screen. These functions feed directly into
 * the `profiles` row that the analyzer reads to compute caution flags
 * (conditions / medications / allergies / pregnancy_status), so any drift
 * here changes user-visible safety behavior.
 */

/**
 * Split a multiline textarea value into trimmed, non-empty lines.
 *
 * The profile-setup screen uses this for `conditions`, `medications`, and
 * `allergies`. Empty / whitespace-only lines are dropped so the analyzer
 * never sees a `""` token.
 */
export function parseLines(text: string): string[] {
  return text.split('\n').map((s) => s.trim()).filter(Boolean);
}

/**
 * Validate a `YYYY-MM-DD` string using a UTC round-trip.
 *
 * Returns `true` only if every component matches the parsed date — this
 * rejects calendar-impossible dates like "2026-02-30" that `new Date()`
 * would otherwise normalize silently into March 2.
 */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Parse a free-form numeric string from a TextInput and clamp by range.
 *
 * Used for height_cm / weight_kg in profile-setup. Returns null when the
 * input is empty, non-numeric, or outside `[min, max]` — caller writes a
 * null into Supabase, which respects the matching CHECK on the column.
 * Never silently mutates the value (e.g. clamping to nearest valid),
 * because the user should re-enter rather than discover the analyzer
 * read a wrong number.
 */
export function parsePositiveNumber(
  value: string,
  min: number,
  max: number,
): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  if (parsed < min || parsed > max) return null;
  // Round to one decimal so the DB NUMERIC(5,2) never stores fp noise like
  // 70.000000001 from a "70" entry that went through a Number cast.
  return Math.round(parsed * 10) / 10;
}

/**
 * Map the profile-setup activity radio to an integer training_frequency_per_week.
 *
 * Returns null when no choice has been made. Values are deliberately coarse
 * — the analyzer treats them as a hint, not a precise count.
 *   sedentary → 0
 *   light     → 2
 *   moderate  → 4
 *   active    → 6
 */
export function activityToFrequency(activity: string | null): number | null {
  if (activity == null) return null;
  switch (activity) {
    case 'sedentary': return 0;
    case 'light': return 2;
    case 'moderate': return 4;
    case 'active': return 6;
    default: return null;
  }
}
