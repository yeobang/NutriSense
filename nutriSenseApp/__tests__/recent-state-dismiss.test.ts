/**
 * Unit tests for the recent-state dismiss helper (B008).
 *
 * Locks the local-day key shape (matches useRecentStateToday's day window)
 * and the read/write contract against AsyncStorage so a dismiss survives a
 * focus refresh but expires at local midnight without any cleanup job.
 */

const mockGetItem = jest.fn<Promise<string | null>, [string]>(() => Promise.resolve(null));
const mockSetItem = jest.fn<Promise<void>, [string, string]>(() => Promise.resolve());

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: any[]) => mockGetItem(...args as [string]),
    setItem: (...args: any[]) => mockSetItem(...args as [string, string]),
  },
}));

import {
  isDismissedToday,
  setDismissedToday,
  todayLocalDateKey,
} from '../lib/recent-state-dismiss';

beforeEach(() => {
  mockGetItem.mockReset();
  mockSetItem.mockReset();
  mockGetItem.mockResolvedValue(null);
  mockSetItem.mockResolvedValue(undefined);
});

describe('todayLocalDateKey', () => {
  it('formats as YYYY-MM-DD with zero-padded month and day', () => {
    const d = new Date(2026, 0, 5); // local Jan 5 2026
    expect(todayLocalDateKey(d)).toBe('2026-01-05');
  });

  it('uses local-time fields, not UTC', () => {
    // 31 Dec 2025 23:00 local — UTC would already be next day in many zones.
    const d = new Date(2025, 11, 31, 23, 0, 0);
    expect(todayLocalDateKey(d)).toBe('2025-12-31');
  });
});

describe('isDismissedToday', () => {
  it('returns true when the stored key matches today', async () => {
    const today = todayLocalDateKey();
    mockGetItem.mockResolvedValueOnce(today);
    await expect(isDismissedToday()).resolves.toBe(true);
  });

  it("returns false when the stored key is yesterday's date", async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    mockGetItem.mockResolvedValueOnce(todayLocalDateKey(yesterday));
    await expect(isDismissedToday()).resolves.toBe(false);
  });

  it('returns false when nothing is stored', async () => {
    mockGetItem.mockResolvedValueOnce(null);
    await expect(isDismissedToday()).resolves.toBe(false);
  });

  it('returns false on AsyncStorage error (never blocks the prompt by accident)', async () => {
    mockGetItem.mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(isDismissedToday()).resolves.toBe(false);
  });
});

describe('setDismissedToday', () => {
  it("writes today's local date under the dismiss key", async () => {
    await setDismissedToday();
    expect(mockSetItem).toHaveBeenCalledTimes(1);
    const [, value] = mockSetItem.mock.calls[0];
    expect(value).toBe(todayLocalDateKey());
  });

  it('swallows AsyncStorage errors silently (best-effort)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(setDismissedToday()).resolves.toBeUndefined();
  });
});
