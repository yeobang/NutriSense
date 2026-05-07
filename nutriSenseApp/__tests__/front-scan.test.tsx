/**
 * Render tests for the front-scan (step 1 of the OCR flow) screen.
 *
 * front-scan is the entry point users land on from
 * `add-supplement → 라벨 스캔`. After they capture a front-of-product
 * photo, the screen stores `{ imageUri, productName }` in ScanContext and
 * routes to `/ocr-review` so the next step can capture the ingredient
 * panel. The contract this test locks:
 *
 *   - The idle state surfaces both retake (camera) and pick-from-gallery
 *     paths PLUS the multi-step indicator (앞면 / 성분 라벨 / 분석 결과).
 *   - After capture, the screen advances to the captured state, exposes a
 *     productName input, and the "다음" button only routes to /ocr-review
 *     when an image actually exists.
 *   - When productName is left empty, the ScanContext payload defaults to
 *     "새 제품" so downstream screens never see an empty product name.
 */

const mockSetFrontScan = jest.fn();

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

jest.mock('expo-image-picker', () => ({
  MediaTypeOptions: { Images: 'Images' },
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('@/contexts/ScanContext', () => ({
  useScanContext: () => ({
    frontScan: null,
    setFrontScan: mockSetFrontScan,
    pendingCandidate: null,
    setPendingCandidate: jest.fn(),
  }),
  ScanContextProvider: ({ children }: { children: React.ReactNode }) => children,
}));

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import FrontScanScreen from '../app/front-scan';
import { router } from 'expo-router';

beforeEach(() => {
  mockSetFrontScan.mockReset();
  (router.push as jest.Mock).mockClear();
  (router.back as jest.Mock).mockClear();
  (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockReset();
  (ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock).mockReset();
  (ImagePicker.launchCameraAsync as jest.Mock).mockReset();
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockReset();
});

describe('FrontScanScreen — idle state', () => {
  it('renders the step indicator, hero, capture buttons, and guide', () => {
    const { getByText } = render(<FrontScanScreen />);
    expect(getByText('라벨 스캔')).toBeTruthy();
    expect(getByText('1 / 2')).toBeTruthy();
    expect(getByText('앞면')).toBeTruthy();
    expect(getByText('성분 라벨')).toBeTruthy();
    expect(getByText('분석 결과')).toBeTruthy();
    expect(getByText('제품 앞면을 촬영해주세요')).toBeTruthy();
    expect(getByText('카메라로 촬영')).toBeTruthy();
    expect(getByText('사진첩에서 선택')).toBeTruthy();
    expect(getByText('이렇게 촬영하세요')).toBeTruthy();
    expect(getByText('밝은 조명, 흔들림 없이')).toBeTruthy();
  });

  it('routes back when the close icon is tapped', () => {
    const { getByText } = render(<FrontScanScreen />);
    fireEvent.press(getByText('[close]'));
    expect(router.back).toHaveBeenCalled();
  });

  it('shows a permission alert and does not launch the camera when permission is denied', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
    });

    const { getByText } = render(<FrontScanScreen />);
    await act(async () => {
      fireEvent.press(getByText('카메라로 촬영'));
    });

    expect(alertSpy).toHaveBeenCalledWith('권한 필요', expect.stringContaining('카메라'));
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});

describe('FrontScanScreen — captured state', () => {
  beforeEach(() => {
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: true,
    });
    (ImagePicker.launchCameraAsync as jest.Mock).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///front-test.jpg' }],
    });
  });

  async function captureFront() {
    const utils = render(<FrontScanScreen />);
    await act(async () => {
      fireEvent.press(utils.getByText('카메라로 촬영'));
    });
    return utils;
  }

  it('reveals product name input and "다음" button after a successful capture', async () => {
    const utils = await captureFront();
    await waitFor(() => {
      expect(utils.getByText('제품명')).toBeTruthy();
    });
    expect(utils.getByText('다음 — 성분 라벨 스캔')).toBeTruthy();
    // Idle-state guide should disappear.
    expect(utils.queryByText('이렇게 촬영하세요')).toBeNull();
  });

  it('routes to /ocr-review with the captured uri and a default product name when empty', async () => {
    const utils = await captureFront();
    await waitFor(() => utils.getByText('다음 — 성분 라벨 스캔'));
    fireEvent.press(utils.getByText('다음 — 성분 라벨 스캔'));

    expect(mockSetFrontScan).toHaveBeenCalledWith({
      imageUri: 'file:///front-test.jpg',
      productName: '새 제품',
    });
    expect(router.push).toHaveBeenCalledWith('/ocr-review');
  });

  it('preserves the typed product name when the user filled the input', async () => {
    const utils = await captureFront();
    await waitFor(() => utils.getByPlaceholderText('예: 종근당 비타민C 1000'));
    fireEvent.changeText(
      utils.getByPlaceholderText('예: 종근당 비타민C 1000'),
      '  종근당 비타민C 1000  ',
    );
    fireEvent.press(utils.getByText('다음 — 성분 라벨 스캔'));

    expect(mockSetFrontScan).toHaveBeenCalledWith({
      imageUri: 'file:///front-test.jpg',
      productName: '종근당 비타민C 1000',
    });
  });
});
