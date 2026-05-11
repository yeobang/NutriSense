/**
 * Barrel for the wearable model + provider abstraction.
 *
 * Consumers import from `@/lib/wearable`, never from individual files.
 * That way we can move provider implementations around without breaking
 * call sites.
 */
export type {
  BodyComposition,
  DailyRollup,
  MissingDataCode,
  MissingDataWarning,
  ProviderCapabilities,
  ProviderInfo,
  RollupSource,
  WearableProviderId,
  WorkoutsSummary,
} from './types';

export type {
  FetchRollupsResult,
  ProviderPermissionVerdict,
  WearableProvider,
} from './provider';

export {
  emptyDailyRollup,
  preflightCapabilityWarnings,
  providerLabel,
} from './provider';

export type { MockProviderOptions, MockScenario } from './providers/mock-provider';
export { createMockProvider, synthesizeRollup } from './providers/mock-provider';
export { createAppleHealthKitProvider } from './providers/apple-healthkit-provider';
