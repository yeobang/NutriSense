/**
 * Render tests for RecentStatePromptCard.
 *
 * Locks the conservative-by-default behavior: the prompt only renders when
 * we are SURE the user hasn't logged today. Loading / error / already-logged
 * all hide the banner so we never nag a user who already complied.
 */

// Lazy callback so mockPush is resolved at call time, not at jest.mock
// hoist time (when the const is still in temporal dead zone).
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: any[]) => mockPush(...args) },
}));

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    Ionicons: ({ name, ...rest }: any) =>
      React.createElement(Text, { ...rest }, `[${name}]`),
  };
});

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import { RecentStatePromptCard } from '../components/recovery/RecentStatePromptCard';

beforeEach(() => {
  mockPush.mockClear();
});

describe('RecentStatePromptCard', () => {
  it('renders the prompt when the user has not logged today', () => {
    const { getByTestId, getByText } = render(
      <RecentStatePromptCard loggedToday={false} isLoading={false} error={null} />,
    );
    expect(getByTestId('recent-state-prompt')).toBeTruthy();
    expect(getByText('오늘 컨디션 어떠세요?')).toBeTruthy();
  });

  it('hides the prompt when already logged today', () => {
    const { queryByTestId } = render(
      <RecentStatePromptCard loggedToday={true} isLoading={false} error={null} />,
    );
    expect(queryByTestId('recent-state-prompt')).toBeNull();
  });

  it('hides the prompt while loading (no flicker on cold start)', () => {
    const { queryByTestId } = render(
      <RecentStatePromptCard loggedToday={false} isLoading={true} error={null} />,
    );
    expect(queryByTestId('recent-state-prompt')).toBeNull();
  });

  it('hides the prompt on error (we never nag with a broken UI)', () => {
    const { queryByTestId } = render(
      <RecentStatePromptCard loggedToday={false} isLoading={false} error={new Error('rls')} />,
    );
    expect(queryByTestId('recent-state-prompt')).toBeNull();
  });

  it('routes to /recent-state-capture on tap', () => {
    const { getByTestId } = render(
      <RecentStatePromptCard loggedToday={false} isLoading={false} error={null} />,
    );
    fireEvent.press(getByTestId('recent-state-prompt'));
    expect(mockPush).toHaveBeenCalledWith('/recent-state-capture');
  });

  it('hides the dismiss button when no onDismiss is wired', () => {
    const { queryByTestId } = render(
      <RecentStatePromptCard loggedToday={false} isLoading={false} error={null} />,
    );
    expect(queryByTestId('recent-state-prompt-dismiss')).toBeNull();
  });

  it('shows the dismiss button and calls onDismiss without navigating away', () => {
    const onDismiss = jest.fn();
    const { getByTestId } = render(
      <RecentStatePromptCard
        loggedToday={false}
        isLoading={false}
        error={null}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.press(getByTestId('recent-state-prompt-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    // Tapping the X must not trigger the card's main onPress route push.
    expect(mockPush).not.toHaveBeenCalled();
  });
});
