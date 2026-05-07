/**
 * Pure helpers for the dashboard tab.
 *
 * Extracted so the avatar-initial and supplement-color logic stay
 * deterministic across renders and can be unit tested without mounting
 * the dashboard tree.
 */

const SUPPLEMENT_COLORS: ReadonlyArray<{ color: string; iconColor: string }> = [
  { color: '#FEF3C7', iconColor: '#F59E0B' },
  { color: '#DCFCE7', iconColor: '#22C55E' },
  { color: '#EBF3EE', iconColor: '#3F7D58' },
  { color: '#FEE2E2', iconColor: '#EF4444' },
  { color: '#F3F4F6', iconColor: '#6B7280' },
  { color: '#FDF4FF', iconColor: '#A855F7' },
];

/**
 * Stable per-name color picker. Same name always maps to the same swatch
 * across sessions so the user's stack visually anchors.
 */
export function getSupplementColor(name: string): { color: string; iconColor: string } {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return SUPPLEMENT_COLORS[hash % SUPPLEMENT_COLORS.length];
}

/**
 * Build the avatar initials from a profile full_name.
 *
 * Returns "?" for null / undefined / empty, otherwise up to 2 leading
 * characters of the first two whitespace-delimited tokens, uppercased.
 */
export function getInitials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .filter(Boolean)
    .join('')
    .toUpperCase();
}
