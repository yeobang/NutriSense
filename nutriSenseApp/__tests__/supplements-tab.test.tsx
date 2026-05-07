/**
 * Render tests for the supplements tab.
 *
 * Locks: skeleton placeholders during load, search filters by name (case-
 * insensitive), empty-state copy when search produces no matches, "+" CTA
 * routes to /add-supplement, and tapping a row routes to /nutrient-detail.
 */

const mockLogs: any[] = [];
let mockLogsLoading = false;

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
  useSupplementLogs: () => ({ logs: mockLogs, isLoading: mockLogsLoading }),
}));

jest.mock('@/components/shared/SkeletonLoader', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SkeletonCard: () => React.createElement(View, { testID: 'skeleton-card' }),
  };
});

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      supplements: {
        title: '내 영양제',
        takenToday: '오늘 복용',
        searchPlaceholder: '영양제 검색...',
        all: '전체',
        vitamins: '비타민',
        minerals: '미네랄',
        fattyAcids: '지방산',
        digestive: '소화',
        count: '개',
        noSupplementsTitle: '결과가 없습니다',
        noSupplementsText: '검색어를 바꾸거나 영양제를 추가해보세요',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import SupplementsScreen from '../app/(tabs)/supplements';
import { router } from 'expo-router';

beforeEach(() => {
  mockLogs.length = 0;
  mockLogsLoading = false;
  (router.push as jest.Mock).mockClear();
});

describe('SupplementsScreen', () => {
  it('renders skeleton cards while loading', () => {
    mockLogsLoading = true;
    const { queryAllByTestId } = render(<SupplementsScreen />);
    expect(queryAllByTestId('skeleton-card').length).toBeGreaterThan(0);
  });

  it('renders an empty-state when there are no logs', () => {
    const { getByText } = render(<SupplementsScreen />);
    expect(getByText('결과가 없습니다')).toBeTruthy();
  });

  it('renders log rows with name, dose, and frequency tags', () => {
    mockLogs.push({
      id: 'l1',
      name: '오메가3',
      source: 'NOW',
      frequency: 'daily',
      nutrient_entries: [{ name: 'EPA', quantity: 500, unit: 'mg' }],
    });
    const { getByText } = render(<SupplementsScreen />);
    expect(getByText('오메가3')).toBeTruthy();
    expect(getByText('NOW')).toBeTruthy();
    expect(getByText('500 mg')).toBeTruthy();
  });

  it('search filters by name case-insensitively and shows empty-state when no match', () => {
    mockLogs.push(
      { id: 'l1', name: 'Omega 3', source: '', frequency: null, nutrient_entries: [] },
      { id: 'l2', name: '비타민 D3', source: '', frequency: null, nutrient_entries: [] },
    );
    const { getByPlaceholderText, queryByText } = render(<SupplementsScreen />);
    expect(queryByText('Omega 3')).toBeTruthy();
    expect(queryByText('비타민 D3')).toBeTruthy();

    fireEvent.changeText(getByPlaceholderText('영양제 검색...'), 'omega');
    expect(queryByText('Omega 3')).toBeTruthy();
    expect(queryByText('비타민 D3')).toBeNull();

    fireEvent.changeText(getByPlaceholderText('영양제 검색...'), 'zzz');
    expect(queryByText('결과가 없습니다')).toBeTruthy();
  });

  it('"+" header CTA routes to /add-supplement', () => {
    const { getAllByText } = render(<SupplementsScreen />);
    // Multiple [add] icons exist; the first one is the header CTA.
    const addIcons = getAllByText('[add]');
    fireEvent.press(addIcons[0]);
    expect(router.push).toHaveBeenCalledWith('/add-supplement');
  });

  it('tapping a supplement row routes to /nutrient-detail', () => {
    mockLogs.push({
      id: 'l1',
      name: '오메가3',
      source: '',
      frequency: null,
      nutrient_entries: [],
    });
    const { getByText } = render(<SupplementsScreen />);
    fireEvent.press(getByText('오메가3'));
    expect(router.push).toHaveBeenCalledWith('/nutrient-detail');
  });
});
