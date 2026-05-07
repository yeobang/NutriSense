/**
 * Render + behavior tests for the auth entry screen.
 *
 * Locks the routing contract that determines whether a user lands on the
 * main tabs or the profile-setup onboarding flow:
 *   - Sign-in success → `/(tabs)`
 *   - Sign-up success → `/profile-setup` (caution-flag profile must be
 *     captured before the analyzer runs against the new user)
 *
 * Also locks: tab switching clears stale auth errors, and the "이름" field
 * only renders in sign-up mode.
 */

const mockSignIn = jest.fn();
const mockSignUp = jest.fn();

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
    auth: {
      signInWithPassword: (...args: any[]) => mockSignIn(...args),
      signUp: (...args: any[]) => mockSignUp(...args),
    },
  },
}));

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      login: {
        tagline: '오늘의 회복',
        signIn: '로그인',
        createAccount: '회원가입',
        fullName: '이름',
        fullNamePlaceholder: '홍길동',
        email: '이메일',
        emailPlaceholder: 'you@nutri.test',
        password: '비밀번호',
        passwordPlaceholder: '••••••',
        forgotPassword: '비밀번호 찾기',
        continueWith: '또는',
        apple: 'Apple',
        google: 'Google',
        terms: '계속하면',
        termsLink: '이용약관',
        and: '과',
        privacyLink: '개인정보처리방침',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import LoginScreen from '../app/login';
import { router } from 'expo-router';

beforeEach(() => {
  mockSignIn.mockReset();
  mockSignUp.mockReset();
  (router.replace as jest.Mock).mockClear();
});

describe('LoginScreen — default sign-in mode', () => {
  it('renders email/password fields and forgot-password link, hides full-name field', () => {
    const { getByText, getByPlaceholderText, queryByPlaceholderText } = render(<LoginScreen />);
    expect(getByPlaceholderText('you@nutri.test')).toBeTruthy();
    expect(getByPlaceholderText('••••••')).toBeTruthy();
    expect(getByText('비밀번호 찾기')).toBeTruthy();
    expect(queryByPlaceholderText('홍길동')).toBeNull();
  });

  it('signs in with email/password and routes to /(tabs) on success', async () => {
    mockSignIn.mockResolvedValueOnce({ error: null });
    const { getByText, getByPlaceholderText, getAllByText } = render(<LoginScreen />);

    fireEvent.changeText(getByPlaceholderText('you@nutri.test'), 'a@b.test');
    fireEvent.changeText(getByPlaceholderText('••••••'), 'pw1234');

    // Two "로그인" texts exist (tab + button); button is the last one.
    const submitButtons = getAllByText('로그인');
    await act(async () => {
      fireEvent.press(submitButtons[submitButtons.length - 1]);
    });

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith({ email: 'a@b.test', password: 'pw1234' });
    });
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('renders the supabase error message and does not navigate on failure', async () => {
    mockSignIn.mockResolvedValueOnce({ error: { message: 'Invalid credentials' } });
    const { getByText, getByPlaceholderText, getAllByText, findByText } = render(<LoginScreen />);

    fireEvent.changeText(getByPlaceholderText('you@nutri.test'), 'a@b.test');
    fireEvent.changeText(getByPlaceholderText('••••••'), 'wrong');
    const submitButtons = getAllByText('로그인');
    await act(async () => {
      fireEvent.press(submitButtons[submitButtons.length - 1]);
    });

    expect(await findByText('Invalid credentials')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('LoginScreen — sign-up mode', () => {
  it('toggles to show the name field and hides forgot-password', () => {
    const { getByText, getByPlaceholderText, queryByText } = render(<LoginScreen />);
    fireEvent.press(getByText('회원가입'));
    expect(getByPlaceholderText('홍길동')).toBeTruthy();
    expect(queryByText('비밀번호 찾기')).toBeNull();
  });

  it('signs up and routes to /profile-setup so the new user captures their profile first', async () => {
    mockSignUp.mockResolvedValueOnce({ error: null });
    const { getByText, getByPlaceholderText, getAllByText } = render(<LoginScreen />);
    fireEvent.press(getByText('회원가입'));

    fireEvent.changeText(getByPlaceholderText('you@nutri.test'), 'new@user.test');
    fireEvent.changeText(getByPlaceholderText('••••••'), 'pw1234');
    const submitButtons = getAllByText('회원가입');
    await act(async () => {
      fireEvent.press(submitButtons[submitButtons.length - 1]);
    });

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith({ email: 'new@user.test', password: 'pw1234' });
    });
    expect(router.replace).toHaveBeenCalledWith('/profile-setup');
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('clears a stale auth error when switching tabs', async () => {
    mockSignIn.mockResolvedValueOnce({ error: { message: 'oops' } });
    const { getByText, getAllByText, getByPlaceholderText, queryByText } = render(<LoginScreen />);

    fireEvent.changeText(getByPlaceholderText('you@nutri.test'), 'a@b.test');
    fireEvent.changeText(getByPlaceholderText('••••••'), 'pw1234');
    const submitButtons = getAllByText('로그인');
    await act(async () => {
      fireEvent.press(submitButtons[submitButtons.length - 1]);
    });
    await waitFor(() => expect(queryByText('oops')).toBeTruthy());

    // Tab switch should wipe the error.
    fireEvent.press(getByText('회원가입'));
    expect(queryByText('oops')).toBeNull();
  });
});
