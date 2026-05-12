/**
 * Screen-level integration test for profile-setup.
 *
 * Walks the user through the 4 onboarding steps and asserts the EXACT
 * payload shape sent to `profiles.update(...)`. The analyzer's caution
 * flags read from `conditions`, `medications`, `allergies`, and
 * `pregnancy_status`, so any drift here changes user-visible safety
 * behavior on the daily-read surface.
 *
 * Date validation is also tested at the boundary: an invalid YYYY-MM-DD
 * must surface an Alert and must NOT call `update`.
 */

// Hoisted-mock-safe captures (jest.mock factories cannot reference
// non-`mock`-prefixed outer vars).
const mockUpdateFn = jest.fn();
const mockEqFn = jest.fn();
const mockAlertSpy = jest.fn();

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

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      update: mockUpdateFn,
    })),
  },
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    session: { user: { id: 'u1' }, access_token: 'jwt' },
    signOut: jest.fn(),
  }),
}));

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      profileSetup: {
        title: '프로필 설정',
        step: '단계',
        of: '/',
        skip: '건너뛰기',
        stepBasic: '기본 정보',
        stepGoals: '건강 목표',
        stepLifestyle: '생활 방식',
        stepHealth: '건강 정보',
        basicTitle: '기본 정보를 알려주세요',
        basicSubtitle: '...',
        gender: '성별',
        male: '남성',
        female: '여성',
        other: '기타',
        prefer_not_to_say: '응답 안 함',
        dateOfBirth: '생년월일',
        dateOfBirthPlaceholder: 'YYYY-MM-DD',
        dateOfBirthHint: '...',
        dateOfBirthInvalidTitle: '생년월일 확인',
        dateOfBirthInvalidMessage: '올바른 날짜를 입력해주세요.',
        weight: '체중 (kg)',
        weightPlaceholder: '70',
        height: '키 (cm)',
        heightPlaceholder: '175',
        goalsTitle: '목표를 선택하세요',
        goalsSubtitle: '...',
        goal_energy: '에너지', goal_immunity: '면역', goal_sleep: '수면',
        goal_fitness: '운동', goal_stress: '스트레스', goal_cognitive: '두뇌',
        goal_weight: '체중', goal_heart: '심장',
        lifestyleTitle: '활동 수준',
        lifestyleSubtitle: '...',
        activity_sedentary: '비활동', activity_sedentary_desc: '...',
        activity_light: '가벼움', activity_light_desc: '...',
        activity_moderate: '보통', activity_moderate_desc: '...',
        activity_active: '활발', activity_active_desc: '...',
        healthTitle: '건강 정보',
        healthSubtitle: '...',
        pregnancyStatus: '임신 / 수유 상태',
        pregnancy_not_applicable: '해당 없음',
        pregnancy_pregnant: '임신 중',
        pregnancy_breastfeeding: '수유 중',
        pregnancy_prefer_not_to_say: '밝히고 싶지 않음',
        conditions: '건강 상태',
        conditionsPlaceholder: '예: 갑상선, 당뇨 (줄바꿈)',
        medications: '복용 의약품',
        medicationsPlaceholder: '예: 아스피린, 메트포르민 (줄바꿈)',
        allergies: '알레르기',
        allergiesPlaceholder: '예: 조개, 대두 (줄바꿈)',
        healthNote: '...',
        continue: '계속하기',
        completeSetup: '설정 완료',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Alert } from 'react-native';
import ProfileSetupScreen from '../app/profile-setup';
import { router } from 'expo-router';

beforeEach(() => {
  mockUpdateFn.mockReset();
  mockEqFn.mockReset();
  mockUpdateFn.mockReturnValue({ eq: mockEqFn });
  mockEqFn.mockResolvedValue({ error: null });
  (router.replace as jest.Mock).mockClear();
  jest.spyOn(Alert, 'alert').mockImplementation(mockAlertSpy);
  mockAlertSpy.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

function advanceSteps(getByText: (s: string) => any, times: number) {
  for (let i = 0; i < times; i += 1) {
    fireEvent.press(getByText('계속하기'));
  }
}

describe('ProfileSetupScreen — analyzer-driving save payload', () => {
  it('walks 4 steps and saves a normalized payload with parsed conditions/medications/allergies', async () => {
    const utils = render(<ProfileSetupScreen />);
    const { getByText, getByPlaceholderText } = utils;

    // Step 0 visible — pick gender + dob, then continue
    fireEvent.press(getByText('여성'));
    fireEvent.changeText(getByPlaceholderText('YYYY-MM-DD'), '1990-05-12');
    advanceSteps(getByText, 1);

    // Step 1: select two goals
    fireEvent.press(getByText('수면'));
    fireEvent.press(getByText('스트레스'));
    advanceSteps(getByText, 1);

    // Step 2: lifestyle (no required fields, just continue)
    advanceSteps(getByText, 1);

    // Step 3: pregnancy + reference + textareas
    fireEvent.press(getByText('수유 중'));
    fireEvent.press(getByText('미국 (NIH)'));
    fireEvent.changeText(
      getByPlaceholderText('예: 갑상선, 당뇨 (줄바꿈)'),
      '갑상선 기능저하증\n\n당뇨\n  ',
    );
    fireEvent.changeText(
      getByPlaceholderText('예: 아스피린, 메트포르민 (줄바꿈)'),
      '와파린',
    );
    fireEvent.changeText(
      getByPlaceholderText('예: 조개, 대두 (줄바꿈)'),
      '대두',
    );

    // Tap "설정 완료" — final step triggers update.
    await act(async () => {
      fireEvent.press(getByText('설정 완료'));
    });

    await waitFor(() => {
      expect(mockUpdateFn).toHaveBeenCalledTimes(1);
    });

    expect(mockUpdateFn).toHaveBeenCalledWith({
      date_of_birth: '1990-05-12',
      gender: 'female',
      pregnancy_status: 'breastfeeding',
      reference_source: 'nih',
      conditions: ['갑상선 기능저하증', '당뇨'],
      medications: ['와파린'],
      allergies: ['대두'],
      goals: ['sleep', 'stress'],
      // New B017 columns. This walkthrough doesn't enter height / weight or
      // tap an activity radio, so all three persist as null — that's the
      // explicit "user skipped this" record the migration's NULLable
      // columns model.
      height_cm: null,
      weight_kg: null,
      training_frequency_per_week: null,
    });
    expect(mockEqFn).toHaveBeenCalledWith('id', 'u1');
    expect((router.replace as jest.Mock)).toHaveBeenCalledWith('/(tabs)');
  });

  it('blocks save and surfaces an Alert when date_of_birth is invalid', async () => {
    const { getByText, getByPlaceholderText } = render(<ProfileSetupScreen />);
    fireEvent.changeText(getByPlaceholderText('YYYY-MM-DD'), '2026-02-30');
    advanceSteps(getByText, 3);

    await act(async () => {
      fireEvent.press(getByText('설정 완료'));
    });

    expect(mockAlertSpy).toHaveBeenCalledWith(
      '생년월일 확인',
      '올바른 날짜를 입력해주세요.',
    );
    expect(mockUpdateFn).not.toHaveBeenCalled();
  });

  it('saves with date_of_birth=null when the field is left blank', async () => {
    const { getByText } = render(<ProfileSetupScreen />);
    advanceSteps(getByText, 3);

    await act(async () => {
      fireEvent.press(getByText('설정 완료'));
    });

    await waitFor(() => expect(mockUpdateFn).toHaveBeenCalledTimes(1));
    const payload = mockUpdateFn.mock.calls[0][0];
    expect(payload.date_of_birth).toBeNull();
    expect(payload.pregnancy_status).toBe('not_applicable');
    expect(payload.reference_source).toBe('kdca');
    expect(payload.conditions).toEqual([]);
    expect(payload.medications).toEqual([]);
    expect(payload.allergies).toEqual([]);
    expect(payload.goals).toEqual([]);
  });
});
