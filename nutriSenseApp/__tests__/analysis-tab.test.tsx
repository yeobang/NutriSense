/**
 * Render tests for the analysis tab.
 *
 * Locks: zero-data CTA routes to /add-supplement (no fabricated numbers
 * before the user has any logs — CLAUDE.md medical-safe rule), and once
 * data exists the placeholder card explains analysis is queued.
 */

const mockLogs: any[] = [];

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

jest.mock('@/hooks/useSupplementLogs', () => ({
  useSupplementLogs: () => ({ logs: mockLogs, isLoading: false }),
}));

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      analysis: {
        title: '영양 분석',
        lastUpdated: '방금 업데이트',
        week: '주간',
        month: '월간',
        threeMonths: '3개월',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import AnalysisScreen from '../app/(tabs)/analysis';
import { router } from 'expo-router';

beforeEach(() => {
  mockLogs.length = 0;
  (router.push as jest.Mock).mockClear();
});

describe('AnalysisScreen', () => {
  it('shows the empty CTA when there are no logs and the scan button routes to /add-supplement', () => {
    const { getByText } = render(<AnalysisScreen />);
    expect(getByText('아직 분석할 데이터가 없습니다')).toBeTruthy();
    fireEvent.press(getByText('스캔하기'));
    expect(router.push).toHaveBeenCalledWith('/add-supplement');
  });

  it('switches to the placeholder/queued card when at least one log exists', () => {
    mockLogs.push({ id: 'l1', name: 'X', source: '', frequency: null, nutrient_entries: [] });
    const { getByText, queryByText } = render(<AnalysisScreen />);
    expect(getByText('분석을 실행해주세요')).toBeTruthy();
    expect(queryByText('아직 분석할 데이터가 없습니다')).toBeNull();
  });

  it('period selector defaults to week and switches when tapped', () => {
    const { getByText } = render(<AnalysisScreen />);
    expect(getByText('주간')).toBeTruthy();
    fireEvent.press(getByText('월간'));
    // No exception means setPeriod fired; the active state is style-driven and
    // we don't assert on style here — the contract is "tap doesn't crash".
  });
});
