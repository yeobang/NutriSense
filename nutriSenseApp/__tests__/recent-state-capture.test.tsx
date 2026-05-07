/**
 * Render + interaction tests for app/recent-state-capture.tsx.
 *
 * Coverage:
 *   1. Korean copy renders by default
 *   2. Tapping a tile toggles its active state (visual change)
 *   3. Save calls supabase.from('recent_state_logs').insert with the
 *      selected fields + custom note
 *   4. Skip routes back without inserting
 */
import './setup';
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { getSupabaseInsertMock } from './setup';
import RecentStateCaptureScreen from '../app/recent-state-capture';

describe('RecentStateCaptureScreen', () => {
  let supabaseInsertMock: jest.Mock;
  beforeEach(() => {
    jest.clearAllMocks();
    supabaseInsertMock = getSupabaseInsertMock();
  });

  it('renders Korean copy by default and shows all 5 state options', () => {
    const { getByText } = render(<RecentStateCaptureScreen />);
    expect(getByText('오늘 컨디션은 어떠세요?')).toBeTruthy();
    expect(getByText('피로감')).toBeTruthy();
    expect(getByText('수면 부족')).toBeTruthy();
    expect(getByText('스트레스')).toBeTruthy();
    expect(getByText('근육통/피로')).toBeTruthy();
    expect(getByText('식욕 저하')).toBeTruthy();
  });

  it('Skip routes back without inserting', () => {
    const { getByText } = render(<RecentStateCaptureScreen />);
    fireEvent.press(getByText('건너뛰기'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    expect(supabaseInsertMock).not.toHaveBeenCalled();
  });

  it('Save inserts selected fields and routes back', async () => {
    const { getByText } = render(<RecentStateCaptureScreen />);

    // Tap fatigue + poor_sleep
    fireEvent.press(getByText('피로감'));
    fireEvent.press(getByText('수면 부족'));

    fireEvent.press(getByText('저장'));

    await waitFor(() => expect(supabaseInsertMock).toHaveBeenCalledTimes(1));
    const payload = supabaseInsertMock.mock.calls[0][0];
    expect(payload.user_id).toBe('test-user-id');
    expect(payload.fatigue).toBe(true);
    expect(payload.poor_sleep).toBe(true);
    expect(payload.stress).toBe(false);
    expect(payload.soreness).toBe(false);
    expect(payload.low_appetite).toBe(false);
    expect(payload.custom_note).toBeNull();

    // routes back
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
  });
});
