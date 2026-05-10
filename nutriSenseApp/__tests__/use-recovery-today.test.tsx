/**
 * Tests for the useRecoveryToday hook.
 *
 * Covers the key states the home tab depends on:
 *   - Fixture-mode short-circuit (returns synthetic payload, no fetch)
 *   - No session (returns null without fetching)
 *   - Successful fetch (data is populated)
 *   - Failure (error is populated, data null)
 *   - refetch() retries
 */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

// Default mocks — overridden per test. Jest's mock factory only allows
// references to identifiers prefixed with `mock` (case-insensitive), so
// every shared variable must use that prefix.
const mockDefaultSession: any = { access_token: 'tok' };
let mockAuthLoading = false;
let mockSession: any = mockDefaultSession;

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ session: mockSession, isLoading: mockAuthLoading }),
}));

jest.mock('expo-router', () => {
  const React = require('react');
  return {
    useFocusEffect: (cb: any) => React.useEffect(() => cb(), []),
  };
});

const mockFetchRecoveryToday = jest.fn();
jest.mock('@/lib/backend-api', () => ({
  fetchRecoveryToday: (...args: any[]) => mockFetchRecoveryToday(...args),
}));

let mockFixtureModeOn = false;
const mockFixtureValue = {
  summary: { id: 'fixture' },
  as_of: '2026-05-10',
  evidence_cards: [],
};
jest.mock('@/lib/recovery-fixture', () => ({
  isFixtureModeEnabled: () => mockFixtureModeOn,
  devModeRecoveryFixture: () => mockFixtureValue,
}));

import { useRecoveryToday } from '../hooks/useRecoveryToday';

function Probe({ onValue }: { onValue: (v: ReturnType<typeof useRecoveryToday>) => void }) {
  const v = useRecoveryToday();
  onValue(v);
  return <Text>{v.isLoading ? 'loading' : 'done'}</Text>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFixtureModeOn = false;
  mockAuthLoading = false;
  mockSession = mockDefaultSession;
});

describe('useRecoveryToday', () => {
  it('returns the fixture and never fetches when fixture mode is enabled', async () => {
    mockFixtureModeOn = true;
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.data).toEqual(mockFixtureValue);
    expect(mockFetchRecoveryToday).not.toHaveBeenCalled();
  });

  it('returns null and skips fetching when there is no session', async () => {
    mockSession = null;
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.data).toBeNull();
    expect(mockFetchRecoveryToday).not.toHaveBeenCalled();
  });

  it('populates data on successful fetch', async () => {
    const payload = {
      summary: { id: 'real-id' },
      as_of: '2026-05-10',
      evidence_cards: [],
    };
    mockFetchRecoveryToday.mockResolvedValueOnce(payload);
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.data).toEqual(payload);
    expect(captured.error).toBeNull();
    expect(mockFetchRecoveryToday).toHaveBeenCalledWith(mockDefaultSession);
  });

  it('captures error on failed fetch', async () => {
    mockFetchRecoveryToday.mockRejectedValueOnce(new Error('네트워크'));
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.error).toBeInstanceOf(Error);
    expect(captured.error.message).toBe('네트워크');
    expect(captured.data).toBeNull();
  });

  it('refetch() re-runs the fetch and clears prior error', async () => {
    mockFetchRecoveryToday.mockRejectedValueOnce(new Error('first fail'));
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.error).not.toBeNull());

    const success = { summary: { id: 'recovered' }, as_of: '2026-05-10', evidence_cards: [] };
    mockFetchRecoveryToday.mockResolvedValueOnce(success);

    await act(async () => {
      await captured.refetch();
    });
    expect(captured.error).toBeNull();
    expect(captured.data).toEqual(success);
  });
});
