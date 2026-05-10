/**
 * Tests for useRecentStateToday.
 *
 * Locks the today-cutoff filter (only rows from today's local-midnight
 * forward count as "logged today") and the auth-loading short-circuit.
 */

const mockUser: any = { id: 'user-1' };
let mockAuthLoading = false;
let mockUserState: any = mockUser;

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mockUserState, isLoading: mockAuthLoading }),
}));

// useFocusEffect requires a navigation container at runtime; stub it to a
// useEffect-equivalent so the hook compiles in tests without that context.
jest.mock('expo-router', () => {
  const React = require('react');
  return {
    useFocusEffect: (cb: any) => React.useEffect(() => cb(), []),
  };
});

const mockData: any[] = [];
let mockError: any = null;
const mockSelect = jest.fn();
const mockEq = jest.fn();
const mockGte = jest.fn();
const mockOrder = jest.fn();
const mockLimit = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: (...a: any[]) => {
        mockSelect(...a);
        return {
          eq: (...a: any[]) => {
            mockEq(...a);
            return {
              gte: (...a: any[]) => {
                mockGte(...a);
                return {
                  order: (...a: any[]) => {
                    mockOrder(...a);
                    return {
                      limit: (...a: any[]) => {
                        mockLimit(...a);
                        return Promise.resolve({ data: mockData, error: mockError });
                      },
                    };
                  },
                };
              },
            };
          },
        };
      },
    }),
  },
}));

import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import { useRecentStateToday } from '../hooks/useRecentStateToday';

function Probe({ onValue }: { onValue: (v: ReturnType<typeof useRecentStateToday>) => void }) {
  const v = useRecentStateToday();
  onValue(v);
  return <Text>{v.isLoading ? 'loading' : 'done'}</Text>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockData.length = 0;
  mockError = null;
  mockUserState = mockUser;
  mockAuthLoading = false;
});

describe('useRecentStateToday', () => {
  it('returns loggedToday=true when a row exists', async () => {
    mockData.push({ id: 'row-1', created_at: new Date().toISOString() });
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.loggedToday).toBe(true);
    expect(captured.todayRowId).toBe('row-1');
  });

  it('returns loggedToday=false when no rows match today', async () => {
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.loggedToday).toBe(false);
    expect(captured.todayRowId).toBeNull();
  });

  it('queries with a today-midnight gte cutoff', async () => {
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    // The gte filter is on created_at and the value is an ISO with T00:00:00
    expect(mockGte).toHaveBeenCalled();
    const [col, value] = mockGte.mock.calls[0];
    expect(col).toBe('created_at');
    expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00$/);
  });

  it('captures error and reports loggedToday=false', async () => {
    mockError = { message: 'rls denied' };
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(captured.error).toBeInstanceOf(Error);
    expect(captured.loggedToday).toBe(false);
  });

  it('skips fetching when there is no user', async () => {
    mockUserState = null;
    let captured: any;
    render(<Probe onValue={(v) => (captured = v)} />);
    await waitFor(() => expect(captured.isLoading).toBe(false));
    expect(mockSelect).not.toHaveBeenCalled();
    expect(captured.loggedToday).toBe(false);
  });
});
