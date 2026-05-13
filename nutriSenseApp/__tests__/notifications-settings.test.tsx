/**
 * Settings notification toggles persistence (B019).
 *
 * Locks the new behavior wired into settings.tsx: on mount the screen
 * reads /v1/notifications/preferences, on toggle it optimistically
 * updates + PUTs, and on PUT failure it reverts the local state.
 */

const mockGetPrefs = jest.fn();
const mockPutPrefs = jest.fn();

jest.mock('@/lib/backend-api', () => ({
  exportAccount: jest.fn(),
  deleteAccount: jest.fn(),
  getNotificationPreferences: (...args: any[]) => mockGetPrefs(...args),
  updateNotificationPreferences: (...args: any[]) => mockPutPrefs(...args),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

jest.mock('expo-linear-gradient', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { LinearGradient: (p: any) => React.createElement(View, p, p.children) };
});

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, ...rest }: any) =>
    React.createElement(Text, { ...rest, accessibilityRole: 'image' }, `[${name}]`);
  return { Ionicons: Icon };
});

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'test-user-id', email: 'test@example.test' },
    session: { access_token: 'fake-jwt' },
    signOut: jest.fn(),
  }),
}));

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    t: {
      settings: {
        title: '설정',
        language: '언어',
        healthProfile: '건강',
        personalInfo: '개인정보',
        healthGoals: '목표',
        medicalConditions: '의학상태',
        notifications: '알림',
        dailyReminders: '일일 리마인더',
        dailyRemindersDesc: '매일 한 번',
        weeklyInsights: '주간 인사이트',
        weeklyInsightsDesc: '주간',
        deficiencyAlerts: '주의 알림',
        deficiencyAlertsDesc: '필요 시',
        appPreferences: '앱 환경설정',
        appearance: '테마',
        appearanceValue: '자동',
        units: '단위',
        unitsValue: '미터법',
        dataPrivacy: '데이터',
        exportData: '내보내기',
        deleteAccount: '계정 삭제',
        premiumMember: '프리미엄',
      },
    },
  }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signOut: jest.fn(() => Promise.resolve()) } },
}));

import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import SettingsScreen from '../app/(tabs)/settings';

const PREFS_DEFAULT = {
  daily_intake_reminder: true,
  weekly_insights: true,
  caution_alert: false,
  sync_status: false,
  streak: false,
  quiet_hours_start: null,
  quiet_hours_end: null,
  quiet_hours_timezone: 'Asia/Seoul',
};

beforeEach(() => {
  mockGetPrefs.mockReset();
  mockPutPrefs.mockReset();
  mockGetPrefs.mockResolvedValue(PREFS_DEFAULT);
  mockPutPrefs.mockResolvedValue(PREFS_DEFAULT);
});

describe('Settings — notification toggles (B019)', () => {
  it('reads preferences on mount', async () => {
    render(<SettingsScreen />);
    await waitFor(() => expect(mockGetPrefs).toHaveBeenCalledTimes(1));
  });

  it('toggling daily reminder PUTs the partial patch', async () => {
    const { getByTestId } = render(<SettingsScreen />);
    await waitFor(() => expect(mockGetPrefs).toHaveBeenCalled());
    await act(async () => {
      fireEvent(getByTestId('notif-toggle-daily_intake_reminder'), 'valueChange', false);
    });
    expect(mockPutPrefs).toHaveBeenCalledTimes(1);
    const [, patch] = mockPutPrefs.mock.calls[0];
    // Patch only carries the toggled field — not the whole prefs object.
    expect(patch).toEqual({ daily_intake_reminder: false });
  });

  it('toggling caution alert flips false → true and PUTs', async () => {
    const { getByTestId } = render(<SettingsScreen />);
    await waitFor(() => expect(mockGetPrefs).toHaveBeenCalled());
    await act(async () => {
      fireEvent(getByTestId('notif-toggle-caution_alert'), 'valueChange', true);
    });
    const [, patch] = mockPutPrefs.mock.calls[0];
    expect(patch).toEqual({ caution_alert: true });
  });

  it('PUT failure reverts the optimistic toggle so UI matches the server', async () => {
    mockPutPrefs.mockRejectedValueOnce(new Error('500'));
    const { getByTestId } = render(<SettingsScreen />);
    await waitFor(() => expect(mockGetPrefs).toHaveBeenCalled());
    const toggle = getByTestId('notif-toggle-weekly_insights');
    expect(toggle.props.value).toBe(true);
    await act(async () => {
      fireEvent(toggle, 'valueChange', false);
    });
    // After PUT rejection, the toggle should be back to true.
    await waitFor(() => expect(toggle.props.value).toBe(true));
  });
});
