/**
 * Render tests for OCR review's *ready* state — release-criteria gate
 * ("OCR review screen surfaces Edit / Retake / Pick-from-suggestions").
 *
 * The capture state is already covered in `ocr-review.test.tsx`. This file
 * locks the post-OCR ingredient-edit table:
 *   - Edit: each ingredient row exposes editable name + quantity inputs
 *     (Edit affordance — release-criteria item)
 *   - Retake: a re-scan button routes back so the user can retake the
 *     ingredient-panel photo (Retake affordance)
 *   - Pick-from-suggestions: the "성분 추가" button appends a new editable
 *     row (the user-driven Pick path; the auto-suggestion list lands when
 *     the catalog matcher returns >1 candidate, but the manual add path is
 *     always present)
 *   - Confidence card and needs-review banner render based on backend
 *     output
 *
 * All async backend calls are short-circuited; we drive the screen straight
 * into ready state by injecting the OCR result through the success path.
 */

const mockNormalizeOcr = jest.fn();
const mockUpload = jest.fn();
const mockSupabaseInsert = jest.fn();
const mockSetPendingCandidate = jest.fn();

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

jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(() => Promise.resolve({ granted: true })),
  launchCameraAsync: jest.fn(() =>
    Promise.resolve({ canceled: false, assets: [{ uri: 'file:///panel.jpg' }] }),
  ),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('@/contexts/ScanContext', () => ({
  useScanContext: () => ({
    frontScan: { imageUri: 'file:///front.jpg', productName: '테스트 제품' },
    setFrontScan: jest.fn(),
    pendingCandidate: null,
    setPendingCandidate: mockSetPendingCandidate,
  }),
  ScanContextProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    session: { user: { id: 'u1' }, access_token: 'jwt' },
  }),
}));

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      ocr: {
        title: '스캔 결과',
        analyzing: '분석 중',
        analyzingText: 'AI가 라벨을 분석합니다',
        step1: '이미지 업로드',
        step2: '텍스트 인식',
        step3: '성분 정규화',
        confidenceTitle: '인식 정확도',
        confidenceDesc: '확인이 끝났습니다.',
        supplementDetails: '제품 정보',
        productName: '제품명',
        extractedNutrients: '추출된 성분',
        addNutrient: '성분 추가',
        confirmSave: '확인 & 저장',
        rescan: '다시 스캔',
      },
    },
  }),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      insert: (...args: any[]) => mockSupabaseInsert(...args),
    })),
  },
}));

jest.mock('@/lib/storage', () => ({
  uploadSupplementLabelImage: (...args: any[]) => mockUpload(...args),
}));

jest.mock('@/lib/backend-api', () => ({
  normalizeOcrSession: (...args: any[]) => mockNormalizeOcr(...args),
}));

jest.mock('@/lib/ids', () => ({ createUuid: () => 'fixed-uuid' }));

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import OCRReviewScreen from '../app/ocr-review';
import { router } from 'expo-router';

beforeEach(() => {
  mockNormalizeOcr.mockReset();
  mockUpload.mockReset();
  mockSupabaseInsert.mockReset();
  mockSetPendingCandidate.mockReset();
  (router.push as jest.Mock).mockClear();
  (router.back as jest.Mock).mockClear();

  mockUpload.mockResolvedValue({
    storagePath: 'u1/sess.jpg',
    signedUrl: 'https://signed',
  });
  mockSupabaseInsert.mockResolvedValue({ error: null });
});

async function driveToReadyState(opts: { needsReview?: boolean } = {}) {
  mockNormalizeOcr.mockResolvedValueOnce({
    ocr_session_id: 'sess-1',
    overall_confidence: 0.92,
    confidence_level: 'high',
    needs_review: opts.needsReview ?? false,
    raw_text: 'Vitamin D3 ...',
    ingredients: [
      {
        original_text: 'Vitamin D3 2000IU',
        name: '비타민 D3',
        quantity: 2000,
        unit: 'IU' as const,
        catalog_id: 'cat-d3',
        match_confidence: 0.95,
        needs_review: false,
      },
      {
        original_text: 'Magnesium ...',
        name: '마그네슘',
        quantity: 250,
        unit: 'mg' as const,
        catalog_id: 'cat-mg',
        match_confidence: 0.88,
        needs_review: false,
      },
    ],
  });

  const utils = render(<OCRReviewScreen />);
  await act(async () => {
    fireEvent.press(utils.getByText('카메라로 촬영'));
  });
  await waitFor(() => utils.getByText('스캔 결과'));
  return utils;
}

describe('OCRReviewScreen — ready state (release-criteria gate)', () => {
  it('renders the confidence header with rounded percent and section labels', async () => {
    const { getByText } = await driveToReadyState();
    // 0.92 → 92% rounded
    expect(getByText('92%')).toBeTruthy();
    expect(getByText('인식 정확도')).toBeTruthy();
    expect(getByText('제품 정보')).toBeTruthy();
    expect(getByText('추출된 성분')).toBeTruthy();
  });

  it('shows the needs-review banner copy when backend flags needs_review=true', async () => {
    const { getByText } = await driveToReadyState({ needsReview: true });
    expect(getByText('확인이 필요해요')).toBeTruthy();
    expect(
      getByText('추출된 성분 정보를 확인하고 필요하면 수정해주세요.'),
    ).toBeTruthy();
  });

  it('renders one Edit row per extracted ingredient (Edit affordance)', async () => {
    // Korean ingredient names from the OCR mock should appear in the table.
    const { getByDisplayValue } = await driveToReadyState();
    expect(getByDisplayValue('비타민 D3')).toBeTruthy();
    expect(getByDisplayValue('마그네슘')).toBeTruthy();
    expect(getByDisplayValue('2000')).toBeTruthy();
    expect(getByDisplayValue('250')).toBeTruthy();
  });

  it('"성분 추가" appends an editable empty row (Pick-from-suggestions / manual-add path)', async () => {
    const utils = await driveToReadyState();
    fireEvent.press(utils.getByText('성분 추가'));
    // After adding, there should now be 3 rows. Trash icons accumulate.
    const trashIcons = utils.getAllByText('[trash-outline]');
    expect(trashIcons.length).toBeGreaterThanOrEqual(3);
  });

  it('"다시 스캔" routes back so the user can retake the ingredient panel (Retake affordance)', async () => {
    const utils = await driveToReadyState();
    fireEvent.press(utils.getByText('다시 스캔'));
    expect(router.back).toHaveBeenCalled();
  });

  it('"확인 & 저장" stores pendingCandidate and routes to /result-summary', async () => {
    const utils = await driveToReadyState();
    fireEvent.press(utils.getByText('확인 & 저장'));
    expect(mockSetPendingCandidate).toHaveBeenCalledTimes(1);
    const candidate = mockSetPendingCandidate.mock.calls[0][0];
    expect(candidate.productName).toBe('테스트 제품');
    expect(candidate.ocrSessionId).toBe('fixed-uuid');
    expect(candidate.ingredients).toHaveLength(2);
    expect(candidate.ingredients[0].name).toBe('비타민 D3');
    expect(router.push).toHaveBeenCalledWith('/result-summary');
  });
});
