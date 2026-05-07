/**
 * Render tests for the consultation-style report preview screen.
 *
 * The screen renders mock data (mockOverview, mockReportStory, mockWarnings)
 * — these tests lock the section structure so a future swap to real
 * analyzer output keeps every required surface (overall, highlights,
 * findings, warnings, discussion).
 */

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

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {} as any,
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import ReportPreviewScreen from '../app/report-preview';
import { router } from 'expo-router';

beforeEach(() => {
  (router.back as jest.Mock).mockClear();
});

describe('ReportPreviewScreen', () => {
  it('renders all section headers in Korean (consultation-style framing)', () => {
    const { getByText } = render(<ReportPreviewScreen />);
    expect(getByText('상담용 미리보기')).toBeTruthy();
    expect(getByText('종합 평가')).toBeTruthy();
    expect(getByText('리포트 핵심')).toBeTruthy();
    expect(getByText('핵심 발견')).toBeTruthy();
    expect(getByText('논의용 경고 요약')).toBeTruthy();
    expect(getByText('상담 준비 요약')).toBeTruthy();
  });

  it('renders the hero copy that frames this as a report, not a wellness feed', () => {
    const { getByText } = render(<ReportPreviewScreen />);
    expect(getByText('논의와 검토를 위한 구조화된 요약입니다.')).toBeTruthy();
  });

  it('back arrow routes back', () => {
    const { getByText } = render(<ReportPreviewScreen />);
    fireEvent.press(getByText('[arrow-back]'));
    expect(router.back).toHaveBeenCalled();
  });
});
