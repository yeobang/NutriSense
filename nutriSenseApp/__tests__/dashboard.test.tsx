/**
 * Render tests for the dashboard tab (today's-read primary surface).
 *
 * Locks the empty-state vs filled-state branching:
 *   - With zero logs: the supplements section shows the empty-state copy
 *     and the nutrient overview / today insight cards are HIDDEN
 *     (CLAUDE.md rule: never show fabricated numbers with no source).
 *   - With logs: supplement rows render, nutrient overview + insight
 *     cards appear with a CTA to the analysis tab.
 *
 * Also locks: tapping the scan CTA routes to /add-supplement.
 */

const mockLogs: any[] = [];
let mockLogsLoading = false;
const mockProfile: any = { full_name: '홍 길동' };
let mockRecovery: { summary: any; isLoading: boolean } = {
  summary: null,
  isLoading: false,
};

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  // The home tab uses useFocusEffect to load the recent-state dismiss flag
  // on focus. In tests we just invoke the callback once at mount so any
  // setState inside still runs, then return its cleanup synchronously.
  useFocusEffect: (cb: () => void | (() => void)) => {
    const cleanup = cb();
    return typeof cleanup === 'function' ? cleanup : undefined;
  },
}));

// AsyncStorage shim — the home tab imports lib/recent-state-dismiss which
// in turn imports the native module. Without this mock the dashboard suite
// fails to even load the file.
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(() => Promise.resolve(null)),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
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

jest.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: mockProfile }),
}));

// useRecoveryToday — main's pattern uses a mutable `mockRecovery` ref so the
// dashboard suite can assert against different summary states. The hook now
// returns BOTH `data` (full response) and `summary` (shortcut); the
// dashboard reads `summary`, so we surface that here and leave `data` null
// for tests that don't care about evidence_cards / stack_insights.
jest.mock('@/hooks/useRecoveryToday', () => ({
  useRecoveryToday: () => ({
    data: mockRecovery.summary
      ? { summary: mockRecovery.summary, as_of: mockRecovery.summary.as_of ?? null, evidence_cards: [], stack_insights: [] }
      : null,
    summary: mockRecovery.summary,
    isLoading: mockRecovery.isLoading,
    error: null,
    refetch: jest.fn(),
  }),
}));

// The home tab adds two more optional hooks behind the merged-in
// answer-first hero. Stub them as no-ops; their behavior is exercised in
// their own suites.
jest.mock('@/hooks/useRecentStateToday', () => ({
  useRecentStateToday: () => ({
    loggedToday: true, // hide the banner in dashboard tests by default
    todayRowId: null,
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));

jest.mock('@/hooks/useAIExplanation', () => ({
  useAIExplanation: () => ({
    status: 'idle',
    data: null,
    error: null,
    request: jest.fn(),
    reset: jest.fn(),
  }),
}));

jest.mock('@/components/shared/SkeletonLoader', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SkeletonListItem: () => React.createElement(View, { testID: 'skeleton-item' }),
  };
});

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      common: { seeAll: '모두 보기', fullReport: '전체 리포트' },
      dashboard: {
        goodMorning: '좋은 아침',
        todayScore: '오늘의 점수',
        fromYesterday: '어제 대비',
        supplements: '영양제',
        today: '오늘',
        taken: '복용 완료',
        remaining: '남음',
        streak: '연속',
        keepGoing: '계속 가요',
        scanLabel: '라벨 스캔',
        scanSub: '카메라 빠른 입력',
        todaysSupplements: '오늘의 영양제',
        nutrientOverview: '영양소 현황',
        todayInsight: '오늘의 인사이트',
        aiInsight: 'AI 인사이트',
      },
      supplements: {
        noSupplementsText: '아직 등록된 영양제가 없습니다',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import DashboardScreen from '../app/(tabs)/index';
import { router } from 'expo-router';

beforeEach(() => {
  mockLogs.length = 0;
  mockLogsLoading = false;
  mockRecovery = { summary: null, isLoading: false };
  (router.push as jest.Mock).mockClear();
});

describe('DashboardScreen — empty state (no supplements)', () => {
  it('shows empty-state copy and HIDES the nutrient overview / insight cards', () => {
    const { getByText, queryByText } = render(<DashboardScreen />);
    expect(getByText('아직 등록된 영양제가 없습니다')).toBeTruthy();
    // Per CLAUDE.md: do not surface fabricated numbers.
    expect(queryByText('영양소 현황')).toBeNull();
    expect(queryByText('오늘의 인사이트')).toBeNull();
  });

  it('renders the user initials in the avatar', () => {
    const { getByText } = render(<DashboardScreen />);
    expect(getByText('홍길')).toBeTruthy();
  });

  it('scan CTA routes to /add-supplement', () => {
    const { getByText } = render(<DashboardScreen />);
    fireEvent.press(getByText('라벨 스캔'));
    expect(router.push).toHaveBeenCalledWith('/add-supplement');
  });
});

describe('DashboardScreen — filled state (one or more logs)', () => {
  beforeEach(() => {
    mockLogs.push(
      {
        id: 'l1',
        name: '오메가3',
        frequency: 'daily',
        nutrient_entries: [{ name: 'EPA', quantity: 500, unit: 'mg' }],
      },
      {
        id: 'l2',
        name: '비타민 D3',
        frequency: 'daily',
        nutrient_entries: [{ name: 'Vitamin D3', quantity: 2000, unit: 'IU' }],
      },
    );
  });

  it('renders the supplement rows and reveals the AI insight card with disclaimer', () => {
    const { getByText } = render(<DashboardScreen />);
    expect(getByText('오메가3')).toBeTruthy();
    expect(getByText('비타민 D3')).toBeTruthy();
    // CLAUDE.md "no fabricated numbers" — the old 영양소 현황 placeholder is
    // gone. The insight card lives on instead with its AI tag + disclaimer.
    expect(getByText('AI 인사이트')).toBeTruthy();
    expect(getByText('참고용입니다')).toBeTruthy();
  });

  it('"분석 탭에서 시작하기" routes to /(tabs)/analysis', () => {
    const { getByText } = render(<DashboardScreen />);
    fireEvent.press(getByText('분석 탭에서 시작하기'));
    expect(router.push).toHaveBeenCalledWith('/(tabs)/analysis');
  });
});

describe('DashboardScreen — loading state', () => {
  it('renders skeleton placeholders instead of the supplement list', () => {
    mockLogsLoading = true;
    const { queryAllByTestId, queryByText } = render(<DashboardScreen />);
    expect(queryAllByTestId('skeleton-item').length).toBeGreaterThan(0);
    // Loading should NOT show empty-state copy yet.
    expect(queryByText('아직 등록된 영양제가 없습니다')).toBeNull();
  });
});

describe('DashboardScreen — recovery card', () => {
  it('shows 데이터 없음 with sync CTA copy when no rollup exists yet', () => {
    const { getByText } = render(<DashboardScreen />);
    expect(getByText('데이터 없음')).toBeTruthy();
    expect(getByText(/Apple Health/)).toBeTruthy();
  });

  it('does NOT render a fabricated N/100 score (CLAUDE.md)', () => {
    const { queryByText } = render(<DashboardScreen />);
    expect(queryByText('82')).toBeNull();
    expect(queryByText('/100')).toBeNull();
  });

  it('renders the Korean status label when backend returns balanced', () => {
    mockRecovery = {
      summary: {
        recovery_status: 'balanced',
        uncertainty_level: 'low',
      },
      isLoading: false,
    };
    const { getByText, queryByTestId } = render(<DashboardScreen />);
    expect(getByText('균형')).toBeTruthy();
    // uncertainty_level=low ⇒ no uncertainty pill
    expect(queryByTestId('recovery-uncertainty')).toBeNull();
  });

  it('surfaces 참고용 tag when uncertainty_level is medium', () => {
    mockRecovery = {
      summary: {
        recovery_status: 'strained',
        uncertainty_level: 'medium',
      },
      isLoading: false,
    };
    const { getByText, getByTestId } = render(<DashboardScreen />);
    expect(getByText('부담')).toBeTruthy();
    expect(getByTestId('recovery-uncertainty')).toBeTruthy();
    expect(getByText('참고용')).toBeTruthy();
  });

  it('shows 불러오는 중… while the hook is loading', () => {
    mockRecovery = { summary: null, isLoading: true };
    const { getByText } = render(<DashboardScreen />);
    expect(getByText('불러오는 중…')).toBeTruthy();
  });
});
