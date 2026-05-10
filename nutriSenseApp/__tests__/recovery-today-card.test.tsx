/**
 * Render tests for the RecoveryTodayCard component (the wearable-first
 * primary surface on the home tab).
 *
 * Locks all four states:
 *   1. Loading skeleton
 *   2. Error state with retry
 *   3. Cold-start (null summary OR insufficient_data)
 *   4. Ready state — status headline + cautions + focus chips + evidence
 *      cards + medical-safe disclaimer (CLAUDE.md rule: disclaimer must
 *      always render alongside any AI/recovery output).
 */

jest.mock('@expo/vector-icons', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const Icon = ({ name, ...rest }: any) =>
    React.createElement(Text, { ...rest, accessibilityRole: 'image' }, `[${name}]`);
  return { Ionicons: Icon };
});

const mockColdPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockColdPush(...args) },
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

import { RecoveryTodayCard } from '../components/recovery/RecoveryTodayCard';
import { devModeRecoveryFixture } from '../lib/recovery-fixture';
import type { EvidenceCardRef, RecoverySummary } from '../lib/backend-api';

function freshSummary(overrides: Partial<RecoverySummary> = {}): RecoverySummary {
  return {
    id: 'sum-1',
    user_id: 'u',
    as_of: '2026-05-10',
    recovery_status: 'fresh',
    uncertainty_level: 'low',
    caution_signals: [],
    suggested_focus_areas: [],
    subjective_state_alignment: 'neutral',
    missing_data_warnings: [],
    suggested_evidence_topics: [],
    rules_version: 'recovery-1.1.0',
    created_at: '2026-05-10T00:00:00Z',
    ...overrides,
  };
}

describe('RecoveryTodayCard — loading state', () => {
  it('renders the loading skeleton', () => {
    const { getByTestId, queryByText } = render(
      <RecoveryTodayCard
        summary={null}
        evidenceCards={[]}
        isLoading={true}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(getByTestId('recovery-card-loading')).toBeTruthy();
    // No headline copy while loading
    expect(queryByText(/오늘 컨디션은/)).toBeNull();
  });
});

describe('RecoveryTodayCard — error state', () => {
  it('renders error message and a retry CTA wired to onRetry', () => {
    const onRetry = jest.fn();
    const { getByTestId, getByText } = render(
      <RecoveryTodayCard
        summary={null}
        evidenceCards={[]}
        isLoading={false}
        error={new Error('네트워크 오류')}
        onRetry={onRetry}
      />,
    );
    expect(getByTestId('recovery-card-error')).toBeTruthy();
    expect(getByText('네트워크 오류')).toBeTruthy();
    fireEvent.press(getByTestId('recovery-card-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('RecoveryTodayCard — cold-start state', () => {
  it('renders cold-start when summary is null', () => {
    const { getByTestId, getByText } = render(
      <RecoveryTodayCard
        summary={null}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(getByTestId('recovery-card-coldstart')).toBeTruthy();
    expect(getByText('데이터가 더 모이면 알려드릴게요')).toBeTruthy();
  });

  it('renders cold-start when status is insufficient_data', () => {
    const { getByTestId } = render(
      <RecoveryTodayCard
        summary={freshSummary({ recovery_status: 'insufficient_data' })}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(getByTestId('recovery-card-coldstart')).toBeTruthy();
  });

  it('cold-start shows the medical-safe disclaimer', () => {
    const { getByText } = render(
      <RecoveryTodayCard
        summary={null}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    // Verbatim — CLAUDE.md medical-safe rule
    expect(getByText(/참고용 정보입니다/)).toBeTruthy();
  });

  it('AI panel renders trigger button in idle when wired', () => {
    const fixture = devModeRecoveryFixture();
    const { getByTestId } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
        aiStatus="idle"
        aiData={null}
        aiError={null}
        onRequestAIExplanation={jest.fn()}
      />,
    );
    expect(getByTestId('ai-explain-trigger')).toBeTruthy();
  });

  it('AI trigger fires onRequestAIExplanation', () => {
    const fixture = devModeRecoveryFixture();
    const onRequest = jest.fn();
    const { getByTestId } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
        aiStatus="idle"
        aiData={null}
        aiError={null}
        onRequestAIExplanation={onRequest}
      />,
    );
    fireEvent.press(getByTestId('ai-explain-trigger'));
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  it('AI panel hidden when no aiStatus is passed (legacy callers)', () => {
    const fixture = devModeRecoveryFixture();
    const { queryByTestId } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(queryByTestId('ai-explain-trigger')).toBeNull();
  });

  it('cold-start CTA routes to /healthkit-permission', () => {
    mockColdPush.mockClear();
    const { getByTestId } = render(
      <RecoveryTodayCard
        summary={null}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    fireEvent.press(getByTestId('recovery-card-connect-cta'));
    expect(mockColdPush).toHaveBeenCalledWith('/healthkit-permission');
  });
});

describe('RecoveryTodayCard — ready state', () => {
  it('renders status headline + caution rows + focus chips + evidence + disclaimer', () => {
    const fixture = devModeRecoveryFixture();
    const { getByTestId, getByText, getAllByText } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={fixture.evidence_cards}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(getByTestId('recovery-card-ready')).toBeTruthy();

    // Strained headline
    expect(getByText('오늘은 회복이 부족해 보여요')).toBeTruthy();

    // At least one caution signal renders in Korean
    expect(getByText(/안정시 심박이 평소보다 많이 높아요/)).toBeTruthy();

    // delta label rendered
    expect(getByText('+12.4%')).toBeTruthy();

    // Focus chips
    expect(getByText('수면 점검')).toBeTruthy();
    expect(getByText('영양제 점검')).toBeTruthy();

    // Evidence claim
    expect(getByText(/HRV가 평소보다 낮을 때는/)).toBeTruthy();

    // Mandatory disclaimer (CLAUDE.md medical-safe rule — same string as cold)
    const disclaimerHits = getAllByText(/참고용 정보입니다/);
    expect(disclaimerHits.length).toBeGreaterThan(0);
  });

  it('expands evidence row on tap to reveal supplement_note', () => {
    const fixture = devModeRecoveryFixture();
    const cardWithNote = fixture.evidence_cards.find(
      (c) => c.supplement_note != null,
    ) as EvidenceCardRef;
    const { getByTestId, queryByText, getByText } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={[cardWithNote]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    // Note hidden by default
    expect(queryByText(cardWithNote.supplement_note as string)).toBeNull();
    // Expand
    fireEvent.press(getByTestId(`evidence-row-${cardWithNote.id}`));
    expect(getByText(cardWithNote.supplement_note as string)).toBeTruthy();
  });

  it('omits the focus section when no focus areas are present', () => {
    const { queryByText } = render(
      <RecoveryTodayCard
        summary={freshSummary()}
        evidenceCards={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(queryByText('점검해볼 것')).toBeNull();
  });
});

describe('RecoveryTodayCard — stack insights section', () => {
  it('renders the section when stack insights are provided', () => {
    const fixture = devModeRecoveryFixture();
    const { getByText, getByTestId } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={fixture.evidence_cards}
        stackInsights={fixture.stack_insights}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(getByText('내 스택 점검')).toBeTruthy();
    // matched_nutrient_name is rendered (the user's actual stack item)
    expect(getByText('마그네슘 글리시네이트')).toBeTruthy();
    // Dose
    expect(getByText('200mg')).toBeTruthy();
    // Topic tag in Korean (not raw 'magnesium_and_sleep')
    expect(getByText(/수면 관련/)).toBeTruthy();
    // Stable testID for the row
    expect(getByTestId('stack-insight-fixture-log-magnesium')).toBeTruthy();
  });

  it('omits the section when no stack insights are present', () => {
    const fixture = devModeRecoveryFixture();
    const { queryByText } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={fixture.evidence_cards}
        stackInsights={[]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    expect(queryByText('내 스택 점검')).toBeNull();
  });

  it('renders insight without dose when quantity is null', () => {
    const fixture = devModeRecoveryFixture();
    const insightNoDose = {
      ...fixture.stack_insights[0],
      current_quantity: null,
      current_unit: null,
      evidence_claim: null,
    };
    const { queryByText, getByText } = render(
      <RecoveryTodayCard
        summary={fixture.summary!}
        evidenceCards={[]}
        stackInsights={[insightNoDose]}
        isLoading={false}
        error={null}
        onRetry={jest.fn()}
      />,
    );
    // Name still renders, dose does not
    expect(getByText('마그네슘 글리시네이트')).toBeTruthy();
    expect(queryByText('200mg')).toBeNull();
  });
});
