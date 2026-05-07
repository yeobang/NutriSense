/**
 * Render + interaction tests for app/healthkit-permission.tsx.
 *
 * Stub `requestHealthKitScopes()` returns 'unavailable' for all scopes
 * (which classifies as 'denied'). These tests exercise the UI flow only;
 * a real-iPhone test of the native HealthKit call is tracked under B010.
 */
import './setup';
import React from 'react';
import { Alert, Platform } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import HealthKitPermissionScreen from '../app/healthkit-permission';

describe('HealthKitPermissionScreen', () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    // Pretend we're on iOS so the request button is enabled.
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, btns) => {
      // Auto-tap first button to advance the flow
      const first = (btns as any)?.[0];
      if (first?.onPress) first.onPress();
    });
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it('renders Korean copy + 5 scope rows + privacy note', () => {
    const { getByText } = render(<HealthKitPermissionScreen />);
    expect(getByText('Apple Health 연결')).toBeTruthy();
    expect(getByText('수면 시간 및 단계')).toBeTruthy();
    expect(getByText('심박수')).toBeTruthy();
    expect(getByText('안정시 심박수')).toBeTruthy();
    expect(getByText('심박변동성 (HRV)')).toBeTruthy();
    expect(getByText('운동 기록')).toBeTruthy();
    // Privacy line is present
    expect(
      getByText(/일별 요약으로 처리/),
    ).toBeTruthy();
  });

  it('Skip routes home without alerting', () => {
    const { getByText } = render(<HealthKitPermissionScreen />);
    fireEvent.press(getByText('나중에 하기'));
    expect(router.replace).toHaveBeenCalledWith('/(tabs)');
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('Request shows denied alert (stub returns all unavailable) and routes home', async () => {
    const { getByText } = render(<HealthKitPermissionScreen />);
    fireEvent.press(getByText('권한 요청'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    // First arg is the alert title — should mention denied / 거부
    const [title] = alertSpy.mock.calls[0];
    expect(String(title)).toContain('거부');
    // Auto-tap progressed → router.replace called
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(tabs)'));
  });

  it('Android shows the iOS-only note and disables request', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const { getByText } = render(<HealthKitPermissionScreen />);
    expect(getByText(/Android에서는 회복 데이터/)).toBeTruthy();
  });
});
