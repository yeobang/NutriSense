import { useCallback, useRef, useState } from 'react';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { useAuth } from '@/contexts/AuthContext';
import { analyzeRecovery } from '@/lib/backend-api';
import { createAppleHealthKitProvider } from '@/lib/wearable/providers/apple-healthkit-provider';
import { syncWearableRollups } from '@/lib/wearable/sync';

export const LAST_SYNC_KEY = '@nutrisense:last_wearable_sync';
const THROTTLE_MS = 60 * 60 * 1000; // 1 hour

export type WearableSyncPhase = 'idle' | 'syncing' | 'done' | 'error' | 'unavailable';

export interface UseWearableSyncResult {
  phase: WearableSyncPhase;
  lastSyncedAt: Date | null;
  runSync: () => Promise<void>;
  forceSync: () => Promise<void>;
}

export function useWearableSync(): UseWearableSyncResult {
  const { session } = useAuth();
  const [phase, setPhase] = useState<WearableSyncPhase>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const isSyncing = useRef(false);

  const runSync = useCallback(async () => {
    if (!session || isSyncing.current) return;

    // Respect the 1-hour throttle so focus events don't hammer the backend.
    try {
      const stored = await AsyncStorage.getItem(LAST_SYNC_KEY);
      if (stored) {
        const lastSync = new Date(stored);
        if (Date.now() - lastSync.getTime() < THROTTLE_MS) {
          setLastSyncedAt(lastSync);
          return;
        }
      }
    } catch {
      // Storage read failure — proceed with sync so data isn't silently stale.
    }

    isSyncing.current = true;
    setPhase('syncing');

    try {
      const provider = createAppleHealthKitProvider();

      if (!(await provider.isAvailable())) {
        setPhase('unavailable');
        isSyncing.current = false;
        return;
      }

      const today = new Date();
      const endDate = today.toISOString().slice(0, 10);
      const windowStart = new Date(today.getTime() - 28 * 24 * 60 * 60 * 1000);
      const startDate = windowStart.toISOString().slice(0, 10);

      await syncWearableRollups(provider, session, { startDate, endDate });
      await analyzeRecovery({ as_of: endDate }, session);

      const now = new Date();
      await AsyncStorage.setItem(LAST_SYNC_KEY, now.toISOString());
      setLastSyncedAt(now);
      setPhase('done');
    } catch (e) {
      if (e instanceof Error && e.message.includes('not available')) {
        setPhase('unavailable');
      } else {
        setPhase('error');
      }
    } finally {
      isSyncing.current = false;
    }
  }, [session]);

  const forceSync = useCallback(async () => {
    try {
      await AsyncStorage.removeItem(LAST_SYNC_KEY);
    } catch { /* ignore */ }
    await runSync();
  }, [runSync]);

  return { phase, lastSyncedAt, runSync, forceSync };
}
