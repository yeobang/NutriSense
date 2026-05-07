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
