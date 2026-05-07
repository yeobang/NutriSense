/**
 * Render + flow tests for the onboarding intro carousel.
 *
 * Locks: Skip routes to /login, the CTA progresses through 4 slides and
 * finally routes to /login when the final slide is reached, and the
 * "이미 계정이 있나요?" quick-link goes to /login as well.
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
      common: { skip: '건너뛰기', next: '다음' },
      onboarding: {
        slide1Title: '라벨을 스캔하세요',
        slide1Desc: '카메라로 빠르게',
        slide2Title: '내 스택과 비교',
        slide2Desc: '겹치는 성분을 확인',
        slide3Title: '안전 체크',
        slide3Desc: '주의사항 한눈에',
        slide4Title: '오늘의 회복',
        slide4Desc: 'Apple Health 통합',
        getStarted: '시작하기',
        haveAccount: '이미 계정이 있나요?',
        signIn: '로그인',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import OnboardingScreen from '../app/onboarding';
import { router } from 'expo-router';

beforeEach(() => {
  (router.replace as jest.Mock).mockClear();
});

describe('OnboardingScreen', () => {
  it('renders the first slide and the Skip CTA', () => {
    const { getByText } = render(<OnboardingScreen />);
    expect(getByText('라벨을 스캔하세요')).toBeTruthy();
    expect(getByText('건너뛰기')).toBeTruthy();
  });

  it('Skip routes immediately to /login', () => {
    const { getByText } = render(<OnboardingScreen />);
    fireEvent.press(getByText('건너뛰기'));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });

  it('CTA shows "다음" on slides 1-3 and "시작하기" on slide 4', () => {
    const { getByText, queryByText } = render(<OnboardingScreen />);
    expect(getByText('다음')).toBeTruthy();
    expect(queryByText('시작하기')).toBeNull();

    fireEvent.press(getByText('다음')); // slide 1 → 2
    fireEvent.press(getByText('다음')); // slide 2 → 3
    fireEvent.press(getByText('다음')); // slide 3 → 4

    expect(getByText('시작하기')).toBeTruthy();
    expect(queryByText('다음')).toBeNull();
  });

  it('"시작하기" tap on the last slide routes to /login', () => {
    const { getByText } = render(<OnboardingScreen />);
    // Advance to slide 4
    fireEvent.press(getByText('다음'));
    fireEvent.press(getByText('다음'));
    fireEvent.press(getByText('다음'));

    fireEvent.press(getByText('시작하기'));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });

  it('"로그인" quick link below the CTA routes to /login', () => {
    const { getByText } = render(<OnboardingScreen />);
    fireEvent.press(getByText('로그인'));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });
});
