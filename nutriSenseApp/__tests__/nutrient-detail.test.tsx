/**
 * Render tests for the nutrient-detail screen.
 *
 * The current screen is a demo/static surface (Vitamin D hardcoded) and
 * predates the post-pivot recovery direction. Tests lock its visual
 * structure — header, status badge, weekly chart day labels, source list,
 * and interactions list — so a future rewrite that wires it to real data
 * has a checklist of the surfaces it must keep.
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

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      nutrientDetail: {
        ofRDA: 'RDA 대비',
        current: '현재 섭취',
        target: '목표',
        tolerableUL: '상한선',
        thisWeek: '이번 주',
        dailyTrend: '일일 추이',
        rdaLine: 'RDA 기준선',
        about: '정보',
        aboutVitD: '비타민 D는 ...',
        sunlight: '햇빛 합성',
        sunlightValue: '15-20분',
        form: '형태',
        formValue: 'D2 / D3',
        fatSoluble: '지용성',
        fatSolubleValue: '식사와 함께',
        yourSources: '내 영양제 출처',
        dailyIntake: '일일 섭취량',
        interactions: '상호작용',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import NutrientDetailScreen from '../app/nutrient-detail';
import { router } from 'expo-router';

beforeEach(() => {
  (router.back as jest.Mock).mockClear();
});

describe('NutrientDetailScreen', () => {
  it('renders the Vitamin D header with status badge and progress label', () => {
    const { getByText, getAllByText } = render(<NutrientDetailScreen />);
    expect(getByText('Vitamin D')).toBeTruthy();
    expect(getByText('Adequate')).toBeTruthy();
    // 78% appears in the hero circle AND in the weekly chart bar values.
    expect(getAllByText('78%').length).toBeGreaterThanOrEqual(1);
    expect(getByText('RDA 대비')).toBeTruthy();
  });

  it('renders all 7 weekday labels for the weekly chart', () => {
    const { getByText } = render(<NutrientDetailScreen />);
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((day) => {
      expect(getByText(day)).toBeTruthy();
    });
  });

  it('lists at least one supplement source row', () => {
    const { getByText } = render(<NutrientDetailScreen />);
    expect(getByText('Vitamin D3')).toBeTruthy();
    expect(getByText(/Nature Made/)).toBeTruthy();
  });

  it('renders both positive and warning interaction entries', () => {
    const { getByText } = render(<NutrientDetailScreen />);
    expect(getByText(/Calcium/)).toBeTruthy();
    expect(getByText(/Magnesium/)).toBeTruthy();
    expect(getByText(/Vitamin A/)).toBeTruthy();
  });

  it('back arrow routes back', () => {
    const { getByText } = render(<NutrientDetailScreen />);
    fireEvent.press(getByText('[arrow-back]'));
    expect(router.back).toHaveBeenCalled();
  });
});
