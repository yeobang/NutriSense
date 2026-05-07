/**
 * Render tests for the add-supplement chooser + manual form.
 *
 * The chooser is the primary stack-input entry point per the pivoted
 * product direction (`docs/product/product-vision.md`): manual entry is the
 * primary path, OCR is a sub-feature. Both must be visible side-by-side.
 *
 * The manual form's "추가" button must stay disabled until BOTH name and
 * dose are populated — this prevents empty stack rows that would later
 * fail in the analyzer's classification step.
 */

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

jest.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'ko',
    setLanguage: jest.fn(),
    isKo: true,
    t: {
      common: { recommended: '권장' },
      addSupplement: {
        title: '영양제 추가',
        howToAdd: '어떻게 추가할까요?',
        scanLabel: '라벨 스캔',
        scanDesc: '카메라로 빠르게',
        manualEntry: '직접 입력',
        manualDesc: '제품 정보를 직접 작성',
        manualTitle: '직접 입력',
        productName: '제품명',
        productNamePlaceholder: '예: 오메가3',
        brand: '브랜드',
        brandPlaceholder: '예: NOW',
        dose: '용량',
        dosePlaceholder: '예: 1000mg',
        category: '카테고리',
        frequency: '복용 빈도',
        notes: '메모',
        notesPlaceholder: '특이사항',
        addButton: '추가하기',
      },
    },
  }),
}));

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import AddSupplementScreen from '../app/add-supplement';
import { router } from 'expo-router';

beforeEach(() => {
  (router.push as jest.Mock).mockClear();
  (router.replace as jest.Mock).mockClear();
  (router.back as jest.Mock).mockClear();
});

describe('AddSupplementScreen — chooser', () => {
  it('renders both scan and manual entry paths side by side', () => {
    const { getByText } = render(<AddSupplementScreen />);
    expect(getByText('영양제 추가')).toBeTruthy();
    expect(getByText('라벨 스캔')).toBeTruthy();
    expect(getByText('직접 입력')).toBeTruthy();
    expect(getByText('어떻게 추가할까요?')).toBeTruthy();
    // The "권장" badge should sit on the scan card
    expect(getByText('권장')).toBeTruthy();
  });

  it('routes to /front-scan when the scan card is tapped', () => {
    const { getByText } = render(<AddSupplementScreen />);
    fireEvent.press(getByText('라벨 스캔'));
    expect(router.push).toHaveBeenCalledWith('/front-scan');
  });

  it('switches into the manual form (without navigation) when the manual card is tapped', () => {
    const { getByText, queryByText } = render(<AddSupplementScreen />);
    expect(queryByText('제품명')).toBeNull();
    fireEvent.press(getByText('직접 입력'));
    expect(getByText('제품명')).toBeTruthy();
    // Manual entry must NOT route — it just toggles the local state.
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('routes back when the close icon is tapped', () => {
    const { getByText } = render(<AddSupplementScreen />);
    fireEvent.press(getByText('[close]'));
    expect(router.back).toHaveBeenCalled();
  });
});

describe('AddSupplementScreen — manual form', () => {
  function openManualForm() {
    const utils = render(<AddSupplementScreen />);
    fireEvent.press(utils.getByText('직접 입력'));
    return utils;
  }

  it('keeps "추가하기" inert until both productName and dose are filled', () => {
    const { getByText, getByPlaceholderText } = openManualForm();

    fireEvent.press(getByText('추가하기'));
    expect(router.replace).not.toHaveBeenCalled();

    fireEvent.changeText(getByPlaceholderText('예: 오메가3'), '오메가3');
    fireEvent.press(getByText('추가하기'));
    expect(router.replace).not.toHaveBeenCalled(); // dose still missing

    fireEvent.changeText(getByPlaceholderText('예: 1000mg'), '1000mg');
    fireEvent.press(getByText('추가하기'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)/supplements');
  });

  it('back arrow returns to the chooser', () => {
    const { getByText, queryByText } = openManualForm();
    expect(queryByText('어떻게 추가할까요?')).toBeNull();
    fireEvent.press(getByText('[arrow-back]'));
    expect(getByText('어떻게 추가할까요?')).toBeTruthy();
  });
});
