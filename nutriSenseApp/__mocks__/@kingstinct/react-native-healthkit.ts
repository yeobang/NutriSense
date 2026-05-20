/**
 * Jest manual mock for @kingstinct/react-native-healthkit.
 * All functions return safe empty-data defaults so tests that import
 * lib/healthkit.ts don't need a native iOS environment.
 *
 * Individual tests can override with jest.mocked(...).mockResolvedValueOnce()
 * when they need specific HealthKit responses.
 */

export enum CategoryValueSleepAnalysis {
  inBed = 0,
  asleepUnspecified = 1,
  asleep = 1,
  awake = 2,
  asleepCore = 3,
  asleepDeep = 4,
  asleepREM = 5,
}

export enum WorkoutActivityType {
  crossTraining = 11,
  cycling = 13,
  functionalStrengthTraining = 20,
  running = 37,
  swimming = 46,
  traditionalStrengthTraining = 50,
  walking = 52,
  yoga = 57,
  other = 3000,
}

export const isHealthDataAvailable = jest.fn(() => false);

export const requestAuthorization = jest.fn(() => Promise.resolve(false));

export const queryCategorySamples = jest.fn(() => Promise.resolve([]));

export const queryQuantitySamples = jest.fn(() => Promise.resolve([]));

export const queryWorkoutSamples = jest.fn(() => Promise.resolve([]));

export const authorizationStatusFor = jest.fn(() => Promise.resolve(0));

export const getRequestStatusForAuthorization = jest.fn(() => Promise.resolve(0));

const mock = {
  CategoryValueSleepAnalysis,
  WorkoutActivityType,
  isHealthDataAvailable,
  requestAuthorization,
  queryCategorySamples,
  queryQuantitySamples,
  queryWorkoutSamples,
  authorizationStatusFor,
  getRequestStatusForAuthorization,
};

export default mock;
