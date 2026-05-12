/**
 * recent-state-dismiss — per-day "don't ask again today" flag for the home
 * tab's recent-state prompt card (B008).
 *
 * The flag is just a YYYY-MM-DD string stored under one key. We compare on
 * read instead of using TTL because the user's "today" is local-day, not
 * 24-hour-from-now. Writing today's date and reading it back makes the
 * flag self-expire at local midnight without any cleanup job.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@nutrisense:recent_state_dismissed_date';

/** Local-day key in YYYY-MM-DD (matches useRecentStateToday's day window). */
export function todayLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function isDismissedToday(now: Date = new Date()): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEY);
    return stored === todayLocalDateKey(now);
  } catch {
    return false;
  }
}

export async function setDismissedToday(now: Date = new Date()): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, todayLocalDateKey(now));
  } catch {
    // Best-effort: a write failure just means the prompt may reappear once.
  }
}
