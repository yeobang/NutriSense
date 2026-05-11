/**
 * Tests for the useRecoveryToday hook.
 *
 * Locks: auth-loading short-circuit, no-session short-circuit, success path,
 * null summary path (no rollups yet), error path. The hook MUST call
 * getRecoveryToday from backend-api so the request flows through the
 * shared Authorization wiring.
 */
import React from 'react';
import { render, act, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

const mockGetRecoveryToday = jest.fn();

jest.mock('@/lib/backend-api', () => ({
  __esModule: true,
  getRecoveryToday: (...args: unknown[]) => mockGetRecoveryToday(...args),
  fetchRecoveryToday: (...args: unknown[]) => mockGetRecoveryToday(...args),
}));

// useFocusEffect requires a NavigationContainer at runtime; stub it to a
// useEffect-equivalent so the hook compiles in this test renderer.
jest.mock('expo-router', () => {
  const React = require('react');
  return {
    useFocusEffect: (cb: any) => React.useEffect(() => cb(), []),
  };
});

// Default: fixture mode off so the hook exercises the real fetch path.
jest.mock('@/lib/recovery-fixture', () => ({
  isFixtureModeEnabled: () => false,
  devModeRecoveryFixture: () => null,
}));

const mockSession = { access_token: 'jwt' } as any;
let mockAuth = { session: mockSession, isLoading: false };

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockAuth,
}));

import { useRecoveryToday } from '../hooks/useRecoveryToday';

function HookProbe({ onResult }: { onResult: (r: ReturnType<typeof useRecoveryToday>) => void }) {
  const result = useRecoveryToday();
  React.useEffect(() => {
    onResult(result);
  }, [result, onResult]);
  return <Text>{result.summary?.recovery_status ?? 'none'}</Text>;
}

beforeEach(() => {
  mockGetRecoveryToday.mockReset();
  mockAuth = { session: mockSession, isLoading: false };
});

describe('useRecoveryToday', () => {
  it('happy path: fetches today and populates summary', async () => {
    mockGetRecoveryToday.mockResolvedValueOnce({
      summary: {
        id: 's1',
        user_id: 'u1',
        as_of: '2026-05-11',
        recovery_status: 'balanced',
        uncertainty_level: 'low',
        caution_signals: [],
        suggested_focus_areas: [],
        subjective_state_alignment: 'aligned',
        missing_data_warnings: [],
        rules_version: 'recovery-1.0.0',
        created_at: '2026-05-11T08:00:00Z',
      },
      as_of: '2026-05-11',
    });
    const results: any[] = [];
    render(<HookProbe onResult={(r) => results.push(r)} />);

    await waitFor(() => {
      expect(results.at(-1)?.summary?.recovery_status).toBe('balanced');
    });
    expect(results.at(-1)?.isLoading).toBe(false);
    expect(results.at(-1)?.error).toBeNull();
    expect(mockGetRecoveryToday).toHaveBeenCalledWith(mockSession);
  });

  it('null summary path: backend says no rollups yet', async () => {
    mockGetRecoveryToday.mockResolvedValueOnce({ summary: null, as_of: null });
    const results: any[] = [];
    render(<HookProbe onResult={(r) => results.push(r)} />);

    await waitFor(() => {
      expect(results.at(-1)?.isLoading).toBe(false);
    });
    expect(results.at(-1)?.summary).toBeNull();
    expect(results.at(-1)?.error).toBeNull();
  });

  it('error path: backend throws → error set, summary stays null', async () => {
    mockGetRecoveryToday.mockRejectedValueOnce(new Error('network down'));
    const results: any[] = [];
    render(<HookProbe onResult={(r) => results.push(r)} />);

    await waitFor(() => {
      expect(results.at(-1)?.error?.message).toBe('network down');
    });
    expect(results.at(-1)?.summary).toBeNull();
    expect(results.at(-1)?.isLoading).toBe(false);
  });

  it('no session → does not fetch; isLoading resolves to false', async () => {
    mockAuth = { session: null as any, isLoading: false };
    const results: any[] = [];
    render(<HookProbe onResult={(r) => results.push(r)} />);

    await waitFor(() => {
      expect(results.at(-1)?.isLoading).toBe(false);
    });
    expect(mockGetRecoveryToday).not.toHaveBeenCalled();
    expect(results.at(-1)?.summary).toBeNull();
  });

  it('auth still loading → hook reports isLoading=true and does not fetch', async () => {
    mockAuth = { session: null as any, isLoading: true };
    const results: any[] = [];
    render(<HookProbe onResult={(r) => results.push(r)} />);
    // Yield one microtask so React commits effects.
    await act(async () => {});
    expect(results.at(-1)?.isLoading).toBe(true);
    expect(mockGetRecoveryToday).not.toHaveBeenCalled();
  });
});
