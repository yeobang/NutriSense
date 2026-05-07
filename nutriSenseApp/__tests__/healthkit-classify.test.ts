/**
 * Pure-function tests for classifyScopeResult.
 *
 * Pulls in lib/healthkit (which depends on react-native Platform). We mock
 * Platform.OS = 'ios' globally so the function runs the iOS branch.
 */
import { Platform } from 'react-native';
import { classifyScopeResult, ScopeResult } from '../lib/healthkit';

beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
});

const ALL_GRANTED: ScopeResult = {
  sleep: 'granted',
  heart_rate: 'granted',
  resting_heart_rate: 'granted',
  hrv: 'granted',
  workouts: 'granted',
  respiration: 'granted',
};

const ALL_DENIED: ScopeResult = {
  sleep: 'denied',
  heart_rate: 'denied',
  resting_heart_rate: 'denied',
  hrv: 'denied',
  workouts: 'denied',
  respiration: 'denied',
};

const ALL_UNAVAILABLE: ScopeResult = {
  sleep: 'unavailable',
  heart_rate: 'unavailable',
  resting_heart_rate: 'unavailable',
  hrv: 'unavailable',
  workouts: 'unavailable',
  respiration: 'unavailable',
};

describe('classifyScopeResult', () => {
  it('returns granted when every required scope is granted', () => {
    expect(classifyScopeResult(ALL_GRANTED)).toBe('granted');
  });

  it('returns granted even when optional respiration is unavailable', () => {
    expect(classifyScopeResult({ ...ALL_GRANTED, respiration: 'unavailable' })).toBe('granted');
  });

  it('returns partial when some required scopes are granted and some not', () => {
    expect(
      classifyScopeResult({ ...ALL_GRANTED, hrv: 'denied', workouts: 'denied' }),
    ).toBe('partial');
  });

  it('returns denied when no required scopes are granted', () => {
    expect(classifyScopeResult(ALL_DENIED)).toBe('denied');
  });

  it('returns platform_unavailable on non-iOS when all unavailable', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    expect(classifyScopeResult(ALL_UNAVAILABLE)).toBe('platform_unavailable');
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
  });

  it('returns denied (not platform_unavailable) on iOS when all unavailable', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(classifyScopeResult(ALL_UNAVAILABLE)).toBe('denied');
  });
});
