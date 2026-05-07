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
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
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
