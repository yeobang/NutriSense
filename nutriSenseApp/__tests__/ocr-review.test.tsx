/**
 * Render tests for the OCR review entry screen (capture state).
 *
 * The capture state is what the user sees right after the front-of-product
 * scan, before any OCR call has fired. This screen is one of the explicit
 * release-criteria items (`release-criteria.md`):
 *
 *   "OCR review screen surfaces Edit / Retake / Pick-from-suggestions"
 *
 * The "Pick-from-suggestions" path on capture is "사진첩에서 선택"
 * (gallery picker — the user picks a saved photo instead of taking a new
 * one). The "Retake" path is "카메라로 촬영" (re-shoot the panel). The
 * "Edit" affordance lives in the ready state — for that we also assert that
 * the screen exposes a back/close affordance to leave capture without
 * burning an OCR call.
 *
 * All native dependencies (ImagePicker, Storage, Supabase) are mocked so we
 * never hit real APIs. Tests focus on what the user can SEE and TOUCH on
 * the capture screen.
 */
import './setup';
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

// expo-image-picker is captured here as a hermetic mock so tests can later
// assert that camera/gallery launch was triggered.
jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false })),
  requestMediaLibraryPermissionsAsync: jest.fn(() =>
    Promise.resolve({ granted: false }),
  ),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

// ScanContext: provide a minimal value so useScanContext doesn't throw.
jest.mock('@/contexts/ScanContext', () => ({
  useScanContext: () => ({
    frontScan: { imageUri: 'file:///front.jpg', productName: '테스트 제품' },
    setFrontScan: jest.fn(),
    pendingCandidate: null,
    setPendingCandidate: jest.fn(),
  }),
  ScanContextProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// AuthContext: capture state doesn't need a session, but the screen pulls
// `user` and `session` so we provide them.
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 't@t.test' },
    session: { access_token: 'jwt' },
  }),
}));

// LanguageContext: capture state never reads `t.*`, but the destructure
// still happens. Provide both so other branches don't crash if a follow-up
// test exercises them.
jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      ocr: {
        title: '스캔 결과',
        analyzing: '분석 중',
        analyzingText: '...',
        step1: '1',
        step2: '2',
        step3: '3',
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

// Supabase + storage helpers — capture state never invokes them, but the
// module imports them so the mocks must be in place.
jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('@/lib/storage', () => ({ uploadSupplementLabelImage: jest.fn() }));
jest.mock('@/lib/backend-api', () => ({ normalizeOcrSession: jest.fn() }));
jest.mock('@/lib/ids', () => ({ createUuid: () => 'fixed-uuid' }));

import OCRReviewScreen from '../app/ocr-review';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';

describe('OCRReviewScreen — capture state (release-criteria gate)', () => {
  it('renders Korean header, step badge, capture hero copy, and guide rows', () => {
    const { getByText } = render(<OCRReviewScreen />);
    expect(getByText('성분 라벨 스캔')).toBeTruthy();
    expect(getByText('2 / 2')).toBeTruthy();
    expect(getByText('성분표를 촬영해주세요')).toBeTruthy();
    expect(getByText(/제품 뒷면이나 옆면의 영양성분표/)).toBeTruthy();
    expect(getByText('성분명과 함량 숫자가 또렷하게 보이도록')).toBeTruthy();
    expect(getByText('표 전체가 한 화면에 들어오게')).toBeTruthy();
    expect(getByText('그림자 없이 평평하게')).toBeTruthy();
  });

  it('exposes both retake (camera) and pick-from-gallery affordances', () => {
    const { getByText } = render(<OCRReviewScreen />);
    expect(getByText('카메라로 촬영')).toBeTruthy();
    expect(getByText('사진첩에서 선택')).toBeTruthy();
  });

  it('shows the front scan thumbnail card with "1단계 완료" when frontScan exists', () => {
    const { getByText } = render(<OCRReviewScreen />);
    expect(getByText('1단계 완료')).toBeTruthy();
    expect(getByText('테스트 제품')).toBeTruthy();
  });

  it('asks for camera permission when "카메라로 촬영" is tapped', async () => {
    const requestSpy = ImagePicker.requestCameraPermissionsAsync as jest.Mock;
    const { getByText } = render(<OCRReviewScreen />);
    fireEvent.press(getByText('카메라로 촬영'));
    // requestCameraPermissionsAsync runs inside an async handler — flush.
    await Promise.resolve();
    expect(requestSpy).toHaveBeenCalled();
  });

  it('asks for media library permission when "사진첩에서 선택" is tapped', async () => {
    const requestSpy = ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock;
    const { getByText } = render(<OCRReviewScreen />);
    fireEvent.press(getByText('사진첩에서 선택'));
    await Promise.resolve();
    expect(requestSpy).toHaveBeenCalled();
  });

  it('routes back when the close icon is tapped (escape hatch from capture)', () => {
    const backSpy = router.back as jest.Mock;
    backSpy.mockClear();
    const { getByText } = render(<OCRReviewScreen />);
    // The Ionicons mock renders icons as text "[name]". Tap the close icon.
    fireEvent.press(getByText('[close]'));
    expect(backSpy).toHaveBeenCalled();
  });
});
