/**
 * Tests for AIExplanationPanel — the inline AI Condition Assistant panel.
 *
 * Locks the 4-state machine (idle / loading / error / success) and the
 * CLAUDE.md medical-safe rule that the disclaimer always renders alongside
 * the AI body and is taken verbatim from the backend (never paraphrased).
 */

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, ...rest }: any) =>
    React.createElement(Text, { ...rest }, `[${name}]`);
  return { Ionicons: Icon };
});

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

import { AIExplanationPanel } from '../components/recovery/AIExplanationPanel';
import type { AIExplainResponseBody } from '../lib/backend-api';

const FAKE_RESPONSE: AIExplainResponseBody = {
  explanation_id: 'e1',
  recovery_summary_id: 'r1',
  response: {
    summary: '오늘은 회복 신호가 약하니 무리하지 마세요.',
    caution_notes: ['며칠 이상 지속되면 전문가 상담을 고려하세요.'],
    suggested_actions: ['수면 7시간 이상 확보', '카페인 오후 6시 이후 피하기'],
    disclaimer: '참고용 정보입니다. 진단·처방을 대체하지 않습니다.',
    model_version: 'test',
    cited_evidence_card_ids: [],
  },
};

describe('AIExplanationPanel', () => {
  it('idle: shows the trigger button', () => {
    const { getByTestId } = render(
      <AIExplanationPanel status="idle" data={null} error={null} onRequest={jest.fn()} />,
    );
    expect(getByTestId('ai-explain-trigger')).toBeTruthy();
  });

  it('idle: trigger calls onRequest', () => {
    const onRequest = jest.fn();
    const { getByTestId } = render(
      <AIExplanationPanel status="idle" data={null} error={null} onRequest={onRequest} />,
    );
    fireEvent.press(getByTestId('ai-explain-trigger'));
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it('loading: shows loading text, hides trigger', () => {
    const { getByTestId, queryByTestId } = render(
      <AIExplanationPanel status="loading" data={null} error={null} onRequest={jest.fn()} />,
    );
    expect(getByTestId('ai-explain-loading')).toBeTruthy();
    expect(queryByTestId('ai-explain-trigger')).toBeNull();
  });

  it('error: renders message + retry button wired to onRequest', () => {
    const onRequest = jest.fn();
    const { getByTestId, getByText } = render(
      <AIExplanationPanel
        status="error"
        data={null}
        error={new Error('네트워크 오류')}
        onRequest={onRequest}
      />,
    );
    expect(getByTestId('ai-explain-error')).toBeTruthy();
    expect(getByText('네트워크 오류')).toBeTruthy();
    fireEvent.press(getByTestId('ai-explain-retry'));
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it('success: renders summary + actions + cautions + disclaimer verbatim', () => {
    const { getByTestId, getByText } = render(
      <AIExplanationPanel
        status="success"
        data={FAKE_RESPONSE}
        error={null}
        onRequest={jest.fn()}
      />,
    );
    expect(getByTestId('ai-explain-success')).toBeTruthy();
    expect(getByText(FAKE_RESPONSE.response.summary)).toBeTruthy();
    // Bullet rendering — at least one suggested action surfaces
    expect(getByText(/수면 7시간 이상 확보/)).toBeTruthy();
    expect(getByText(/카페인 오후 6시 이후 피하기/)).toBeTruthy();
    // Caution
    expect(getByText(/며칠 이상 지속되면/)).toBeTruthy();
    // CLAUDE.md rule: disclaimer is taken verbatim from the backend
    expect(getByText(FAKE_RESPONSE.response.disclaimer)).toBeTruthy();
  });

  it('success with no actions or cautions: only summary + disclaimer', () => {
    const sparse: AIExplainResponseBody = {
      ...FAKE_RESPONSE,
      response: {
        ...FAKE_RESPONSE.response,
        suggested_actions: [],
        caution_notes: [],
      },
    };
    const { queryByText, getByText } = render(
      <AIExplanationPanel status="success" data={sparse} error={null} onRequest={jest.fn()} />,
    );
    expect(getByText(sparse.response.summary)).toBeTruthy();
    expect(queryByText('오늘 해볼 것')).toBeNull();
    expect(queryByText('주의')).toBeNull();
    expect(getByText(sparse.response.disclaimer)).toBeTruthy();
  });
});
