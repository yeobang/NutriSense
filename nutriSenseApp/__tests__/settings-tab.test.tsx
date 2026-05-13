/**
 * Render tests for the settings tab.
 *
 * Locks: 4 supported language rows render, the active language is marked,
 * tapping a different language calls setLanguage, "프로필 편집" routes to
 * /profile-setup.
 */

const mockSetLanguage = jest.fn();
let mockLanguage: 'ko' | 'en' | 'ja' | 'zh' = 'ko';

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

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: mockLanguage,
    setLanguage: mockSetLanguage,
    isKo: mockLanguage === 'ko',
    t: {
      settings: {
        title: '설정',
        premiumMember: '프리미엄',
        language: '언어',
        healthProfile: '건강 프로필',
        personalInfo: '개인 정보',
        healthGoals: '건강 목표',
        medicalConditions: '의학 정보',
        notifications: '알림',
        dailyReminders: '일일 알림',
        dailyRemindersDesc: '매일',
        weeklyInsights: '주간 요약',
        weeklyInsightsDesc: '주마다',
        deficiencyAlerts: '결핍 경고',
        deficiencyAlertsDesc: '필요 시',
        appPreferences: '앱 설정',
        appearance: '테마',
        appearanceValue: '시스템',
        units: '단위',
        unitsValue: '미터법',
        dataPrivacy: '데이터 및 개인정보',
        exportData: '데이터 내보내기',
        deleteAccount: '계정 삭제',
        support: '지원',
        helpCenter: '도움말 센터',
        contactSupport: '문의하기',
        rateApp: '앱 평가하기',
        signOut: '로그아웃',
      },
    },
  }),
}));

// Settings now imports useAuth + supabase.auth (B015 deletion flow).
// Stub both so the test doesn't pull AsyncStorage's native module via
// the real lib/supabase init path.
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    session: { access_token: 'jwt-test' },
    user: { id: 'u1', email: 'test@example.com' },
    isLoading: false,
    signOut: jest.fn(),
  }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { signOut: jest.fn(() => Promise.resolve()) } },
}));

jest.mock('@/lib/backend-api', () => ({
  exportAccount: jest.fn(),
  deleteAccount: jest.fn(),
  // B019 — settings now reads + writes notification preferences. Stub both
  // so no real fetch happens during render. The B019-specific test suite
  // exercises the persist-on-toggle behavior in detail.
  getNotificationPreferences: jest.fn(() =>
    Promise.resolve({
      daily_intake_reminder: true,
      weekly_insights: true,
      caution_alert: false,
      sync_status: false,
      streak: false,
      quiet_hours_start: null,
      quiet_hours_end: null,
      quiet_hours_timezone: 'Asia/Seoul',
    }),
  ),
  updateNotificationPreferences: jest.fn(() =>
    Promise.resolve({
      daily_intake_reminder: true,
      weekly_insights: true,
      caution_alert: false,
      sync_status: false,
      streak: false,
      quiet_hours_start: null,
      quiet_hours_end: null,
      quiet_hours_timezone: 'Asia/Seoul',
    }),
  ),
}));

import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import SettingsScreen from '../app/(tabs)/settings';
import { router } from 'expo-router';

beforeEach(() => {
  mockSetLanguage.mockClear();
  mockLanguage = 'ko';
  (router.push as jest.Mock).mockClear();
});

describe('SettingsScreen', () => {
  it('renders all 4 language rows', () => {
    const { getByText } = render(<SettingsScreen />);
    expect(getByText('한국어')).toBeTruthy();
    expect(getByText('English')).toBeTruthy();
    expect(getByText('日本語')).toBeTruthy();
    expect(getByText('中文 (简体)')).toBeTruthy();
  });

  it('tapping a different language fires setLanguage with the chosen id', () => {
    const { getByText } = render(<SettingsScreen />);
    fireEvent.press(getByText('English'));
    expect(mockSetLanguage).toHaveBeenCalledWith('en');
  });

  it('"프로필 편집" pencil routes to /profile-setup', () => {
    const { getByText } = render(<SettingsScreen />);
    fireEvent.press(getByText('[pencil-outline]'));
    expect(router.push).toHaveBeenCalledWith('/profile-setup');
  });

  it('"개인 정보" row also routes to /profile-setup', () => {
    const { getByText } = render(<SettingsScreen />);
    fireEvent.press(getByText('개인 정보'));
    expect(router.push).toHaveBeenCalledWith('/profile-setup');
  });
});

// ---------------------------------------------------------------------------
// B015 — PIPA / GDPR data export + account deletion
// ---------------------------------------------------------------------------

// Module-level Alert spy. `jest.spyOn(Alert, 'alert').mockImplementation(fn)`
// only catches calls when the spy is set up via mockImplementation BEFORE
// the press fires; using a stable module-level fn matches the pattern used
// in profile-setup.test.tsx where the same approach works.
const mockAlertSpy = jest.fn();

describe('SettingsScreen — B015 data export + account deletion', () => {
  const { exportAccount, deleteAccount } = jest.requireMock('@/lib/backend-api');
  const supabaseMock = jest.requireMock('@/lib/supabase').supabase;
  const { Alert, Share } = require('react-native');

  beforeEach(() => {
    jest.spyOn(Alert, 'alert').mockImplementation(mockAlertSpy as any);
    mockAlertSpy.mockReset();
    (exportAccount as jest.Mock).mockReset();
    (deleteAccount as jest.Mock).mockReset();
    (supabaseMock.auth.signOut as jest.Mock).mockClear();
    (router.replace as jest.Mock).mockClear();
  });

  it('export button fetches /v1/account/export and hands the JSON to Share', async () => {
    (exportAccount as jest.Mock).mockResolvedValueOnce({
      exported_at: '2026-05-12T00:00:00Z',
      schema_version: 1,
      user_id: 'u1',
      tables: {
        profiles: [{ id: 'u1' }],
        supplement_logs: [{ id: 'l1' }, { id: 'l2' }],
      },
    });
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValueOnce({ action: 'sharedAction' });

    const { getByText } = render(<SettingsScreen />);
    // B019: settings.tsx loads notification preferences in useEffect on
    // mount. Flush that promise before pressing other buttons so the
    // press's own act() flush isn't blocked waiting for it.
    const { getNotificationPreferences } = jest.requireMock('@/lib/backend-api');
    await waitFor(() => expect(getNotificationPreferences).toHaveBeenCalled());
    await act(async () => {
      fireEvent.press(getByText('데이터 내보내기'));
    });

    expect(exportAccount).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledTimes(1);
    const sharePayload = shareSpy.mock.calls[0][0] as { title?: string; message?: string };
    expect(sharePayload.title).toContain('u1');
    expect(sharePayload.message).toContain('"schema_version": 1');
    expect(sharePayload.message).toContain('"user_id": "u1"');
    expect(mockAlertSpy).toHaveBeenCalled();
    const alertBody = mockAlertSpy.mock.calls[0][1];
    expect(alertBody).toContain('3');
  });

  it('export failure surfaces the error message via Alert', async () => {
    (exportAccount as jest.Mock).mockRejectedValueOnce(new Error('network down'));

    const { getByText } = render(<SettingsScreen />);
    const { getNotificationPreferences } = jest.requireMock('@/lib/backend-api');
    await waitFor(() => expect(getNotificationPreferences).toHaveBeenCalled());
    await act(async () => {
      fireEvent.press(getByText('데이터 내보내기'));
    });

    expect(mockAlertSpy).toHaveBeenCalledWith('데이터 내보내기 실패', 'network down');
  });

  it('delete account shows a destructive confirmation Alert before any backend call', () => {
    const { getByText } = render(<SettingsScreen />);
    fireEvent.press(getByText('계정 삭제'));

    expect(mockAlertSpy).toHaveBeenCalledTimes(1);
    const buttons = mockAlertSpy.mock.calls[0][2] as Array<{ text: string; style?: string }>;
    expect(buttons.map((b) => b.text)).toEqual(['취소', '삭제']);
    expect(buttons[1].style).toBe('destructive');
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('confirming deletion calls DELETE /v1/account, signs out, routes to /onboarding', async () => {
    (deleteAccount as jest.Mock).mockResolvedValueOnce(undefined);

    const { getByText } = render(<SettingsScreen />);
    const { getNotificationPreferences } = jest.requireMock('@/lib/backend-api');
    await waitFor(() => expect(getNotificationPreferences).toHaveBeenCalled());
    fireEvent.press(getByText('계정 삭제'));

    const buttons = mockAlertSpy.mock.calls[0][2] as Array<{ text: string; onPress?: () => Promise<void> | void }>;
    const confirm = buttons.find((b) => b.text === '삭제');
    expect(confirm).toBeDefined();
    await act(async () => {
      await confirm?.onPress?.();
    });

    expect(deleteAccount).toHaveBeenCalledTimes(1);
    expect(supabaseMock.auth.signOut).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith('/onboarding');
  });
});
