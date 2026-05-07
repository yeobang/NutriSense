/**
 * Render tests for `app/result-summary.tsx` (today's-read primary surface).
 *
 * Locks the medical-safe contract from CLAUDE.md:
 *   - Loading state shows the loading copy while previewAnalysis is in flight
 *   - Error state surfaces a non-empty error message + back button
 *   - When the AI assistant returns a body, the disclaimer card MUST appear
 *     verbatim with the response.disclaimer text. AI output never appears
 *     without the disclaimer block.
 *   - Sticky action bar shows "확인 후 저장" when the analyzer flags
 *     attention_needed and "저장" otherwise.
 */

const mockPreviewAnalysis = jest.fn();
const mockPreviewAiExplain = jest.fn();
const mockCreateSupplementLog = jest.fn();
const mockSetPendingCandidate = jest.fn();
let mockPendingCandidate: any = null;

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

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    session: { user: { id: 'u1' }, access_token: 'jwt' },
    signOut: jest.fn(),
  }),
}));

jest.mock('@/contexts/ScanContext', () => ({
  useScanContext: () => ({
    pendingCandidate: mockPendingCandidate,
    setPendingCandidate: mockSetPendingCandidate,
    frontScan: null,
    setFrontScan: jest.fn(),
  }),
  ScanContextProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/lib/backend-api', () => ({
  previewAnalysis: (...args: any[]) => mockPreviewAnalysis(...args),
  previewAiExplain: (...args: any[]) => mockPreviewAiExplain(...args),
  createSupplementLog: (...args: any[]) => mockCreateSupplementLog(...args),
}));

jest.mock('@/lib/ids', () => ({ createUuid: () => 'fixed-uuid' }));

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import ResultSummaryScreen from '../app/result-summary';

beforeEach(() => {
  mockPreviewAnalysis.mockReset();
  mockPreviewAiExplain.mockReset();
  mockCreateSupplementLog.mockReset();
  mockSetPendingCandidate.mockReset();
  mockPendingCandidate = {
    productName: '비타민 D3',
    notes: '',
    ocrSessionId: 'sess-1',
    ingredients: [
      {
        id: 'i1',
        name: 'Vitamin D3',
        quantity: 2000,
        quantityText: '2000',
        unit: 'IU',
        catalog_id: null,
        match_confidence: 0.9,
        original_text: 'Vitamin D3 2000IU',
        needs_review: false,
      },
    ],
  };
});

function buildPreview(overrides: Partial<any> = {}) {
  return {
    overall_status: 'on_track',
    summary_counts: { reduce: 0, keep: 1, consider_adding: 0, unclassified: 0 },
    summary_display: { headline_key: 'k', body_key: 'b', body_params: {} },
    classifications: [
      {
        nutrient_entry_id: 'e1',
        catalog_id: null,
        name: 'Vitamin D3',
        quantity: 2000,
        unit: 'IU',
        classification: 'keep',
        reason_code: 'WITHIN_RANGE',
      },
    ],
    candidate_nutrient_ids: ['e1'],
    interaction_warnings: [],
    cost_insights: [],
    ...overrides,
  };
}

describe('ResultSummaryScreen — loading state', () => {
  it('renders the loading copy until previewAnalysis resolves', () => {
    mockPreviewAnalysis.mockReturnValue(new Promise(() => {})); // never resolves
    const { getByText } = render(<ResultSummaryScreen />);
    expect(getByText('스택과 비교하는 중입니다...')).toBeTruthy();
  });
});

describe('ResultSummaryScreen — error state', () => {
  it('shows the error title + message when previewAnalysis rejects', async () => {
    mockPreviewAnalysis.mockRejectedValueOnce(new Error('서버 응답 실패'));
    const { findByText } = render(<ResultSummaryScreen />);
    expect(await findByText('결과를 불러올 수 없습니다')).toBeTruthy();
    expect(await findByText('서버 응답 실패')).toBeTruthy();
  });

  it('shows the missing-candidate error when there is no pendingCandidate', async () => {
    mockPendingCandidate = null;
    const { findByText } = render(<ResultSummaryScreen />);
    expect(
      await findByText('스캔 결과를 불러올 수 없습니다. 다시 스캔해주세요.'),
    ).toBeTruthy();
  });
});

describe('ResultSummaryScreen — ready state', () => {
  it('renders the product name hero, all 6 section headers, and the "저장" CTA when on_track', async () => {
    mockPreviewAnalysis.mockResolvedValueOnce(buildPreview({ overall_status: 'on_track' }));
    const { findByText, getByText } = render(<ResultSummaryScreen />);
    expect(await findByText('비타민 D3')).toBeTruthy();

    expect(getByText('이 제품은 무엇인가요?')).toBeTruthy();
    expect(getByText('주요 성분')).toBeTruthy();
    expect(getByText('현재 스택과 겹치나요?')).toBeTruthy();
    expect(getByText('주의할 점')).toBeTruthy();
    expect(getByText('다음 단계')).toBeTruthy();
    expect(getByText('AI 어시스턴트 설명')).toBeTruthy();

    // Sticky bar primary CTA — on_track defaults to "저장"
    expect(getByText('저장')).toBeTruthy();
  });

  it('switches the primary CTA to "확인 후 저장" when the analyzer flags attention_needed', async () => {
    mockPreviewAnalysis.mockResolvedValueOnce(
      buildPreview({
        overall_status: 'attention_needed',
        classifications: [
          {
            nutrient_entry_id: 'e1',
            catalog_id: null,
            name: 'Vitamin D3',
            quantity: 6000,
            unit: 'IU',
            classification: 'reduce',
            reason_code: 'ABOVE_UPPER_LIMIT',
          },
        ],
      }),
    );
    const { findByText } = render(<ResultSummaryScreen />);
    expect(await findByText('확인 후 저장')).toBeTruthy();
  });
});

describe('ResultSummaryScreen — AI disclaimer invariant', () => {
  it('renders the disclaimer text verbatim alongside the AI body when previewAiExplain resolves', async () => {
    mockPreviewAnalysis.mockResolvedValueOnce(buildPreview());
    mockPreviewAiExplain.mockResolvedValueOnce({
      response: {
        summary: '오늘 스택은 무리가 없습니다.',
        caution_notes: ['카페인 섭취량을 확인하세요.'],
        suggested_actions: ['수면을 7시간 이상 확보하세요.'],
        disclaimer: '이 내용은 참고용입니다. 의료적 결정은 전문가와 상의하세요.',
        model_version: 'llama-3.3-70b',
      },
    });
    const { findByText } = render(<ResultSummaryScreen />);
    // Wait for ready state, then trigger AI fetch
    const aiCta = await findByText('AI 설명 보기');
    await act(async () => {
      fireEvent.press(aiCta);
    });

    // Body parts
    expect(await findByText('오늘 스택은 무리가 없습니다.')).toBeTruthy();
    expect(await findByText('카페인 섭취량을 확인하세요.')).toBeTruthy();
    expect(await findByText('수면을 7시간 이상 확보하세요.')).toBeTruthy();
    // Critical: disclaimer must appear verbatim — CLAUDE.md medical-safe rule.
    expect(
      await findByText('이 내용은 참고용입니다. 의료적 결정은 전문가와 상의하세요.'),
    ).toBeTruthy();
    // Model badge
    expect(await findByText('모델: llama-3.3-70b')).toBeTruthy();
  });

  it('shows error state with retry when previewAiExplain rejects, without leaking partial copy', async () => {
    mockPreviewAnalysis.mockResolvedValueOnce(buildPreview());
    mockPreviewAiExplain.mockRejectedValueOnce(new Error('AI 서버 오류'));
    const { findByText, queryByText } = render(<ResultSummaryScreen />);
    const aiCta = await findByText('AI 설명 보기');
    await act(async () => {
      fireEvent.press(aiCta);
    });
    expect(await findByText('AI 서버 오류')).toBeTruthy();
    expect(await findByText('다시 시도')).toBeTruthy();
    // No partial AI body should leak.
    expect(queryByText('모델: llama-3.3-70b')).toBeNull();
  });
});

describe('ResultSummaryScreen — save flow', () => {
  it('saves the candidate and routes to /(tabs)/supplements on success', async () => {
    mockPreviewAnalysis.mockResolvedValueOnce(buildPreview());
    mockCreateSupplementLog.mockResolvedValueOnce({});
    const { findByText } = render(<ResultSummaryScreen />);
    const saveBtn = await findByText('저장');
    await act(async () => {
      fireEvent.press(saveBtn);
    });
    await waitFor(() => {
      expect(mockCreateSupplementLog).toHaveBeenCalledTimes(1);
    });
    const [body] = mockCreateSupplementLog.mock.calls[0];
    expect(body.name).toBe('비타민 D3');
    expect(body.source).toBe('ocr');
    expect(body.nutrient_entries).toHaveLength(1);
    expect(body.nutrient_entries[0]).toMatchObject({
      name: 'Vitamin D3',
      quantity: 2000,
      unit: 'IU',
    });
    expect(mockSetPendingCandidate).toHaveBeenCalledWith(null);
  });
});
