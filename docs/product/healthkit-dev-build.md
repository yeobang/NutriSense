# HealthKit + Expo development build — transition guide

> Created 2026-05-04 to track Blocker B010 (HealthKit native integration). This document captures **what needs to happen** before any HealthKit code can run, and **how to verify** at each step.

## 2026-05-11 update — client-side prep landed

The client-side wiring that needs to be in place BEFORE the native build is ready is now done. After the dev-client build lands, **only the body of `requestHealthKitScopes` and `readDailyRollup` in `nutriSenseApp/lib/healthkit.ts` changes**. Everything else — provider abstraction, sync, recovery analyzer call, home tab UI — already runs against `nutriSenseApp/lib/wearable/providers/apple-healthkit-provider.ts` today (with all-null rollups treated as missing-data signals).

What's already in place (verifiable from `npm test` / `tsc --noEmit`):

- `lib/wearable/types.ts` + `provider.ts` — canonical `DailyRollup` + `WearableProvider` contract every source normalizes into
- `lib/wearable/providers/apple-healthkit-provider.ts` — wraps `lib/healthkit.ts` and exposes the WearableProvider interface; ready to consume the real native call once the dev-client is installed
- `lib/wearable/providers/mock-provider.ts` — deterministic synthetic rollups for analyzer-path validation without a device
- `lib/wearable/sync.ts` + `lib/backend-api.ts::postWearableRollups` — POSTs translated rollups to `/v1/wearable/rollups` in <=90-rollup batches
- `hooks/useRecoveryToday.ts` — calls `GET /v1/recovery/today`
- `app/(tabs)/index.tsx` — home tab renders the Korean status label (CLAUDE.md fabricated-number rule) + uncertainty pill
- `__tests__/wearable-e2e.test.ts` — e2e golden lock for the whole client contract with fetch mocked

What still requires the native dev build (the remainder of B010):

- `npx expo install expo-dev-client @kingstinct/react-native-healthkit`
- Replace the TODO stubs at `lib/healthkit.ts:56-78` (`requestHealthKitScopes`) and `lib/healthkit.ts:111-121` (`readDailyRollup`) with the real native calls — signatures and call sites are final
- EAS dev build + install on a physical iPhone
- Manual verification of the granted / partial / denied paths in iOS Settings → Privacy → Health

## Why a development build is required

Expo Go cannot link arbitrary native modules. The HealthKit packages we need (`@kingstinct/react-native-healthkit` or `react-native-health`) are native modules that only work in:

- A **development build** (Expo's recommended replacement for Expo Go for non-stock native code), OR
- A **bare workflow** project (full eject)

We will use a **development build** because:
- Same DX as Expo Go (Metro hot reload, JS-only code) plus arbitrary native modules.
- `expo-dev-client` package handles the dev menu and live reload.
- EAS Build hosts the native binaries; team members install once, then JS changes don't require a rebuild.
- No eject required — we can return to Expo-managed updates if needed.

## Decision points to settle before any code change

| Decision | Options | Default |
|---|---|---|
| HealthKit package | `@kingstinct/react-native-healthkit` (modern, TS-native, active) vs `react-native-health` (older, JS-typed) | `@kingstinct/react-native-healthkit` |
| Build platform | EAS Build (cloud) vs local Xcode | **EAS Build** for team distribution; local Xcode for iteration |
| iOS deployment target | iOS 14+ (HealthKit feature parity), iOS 13+ (broader reach) | iOS 14+ matches HRV API maturity |
| Android wearable story | Defer (separate Garmin / Strava adapter), OR add Health Connect | **Defer for first-open** — first-open is iOS-only on the wearable side |
| HealthKit scopes (initial) | Full read scope vs minimal | **Minimal**: sleep, HR, RHR, HRV, workouts. Add respiration only if available. |

These should be logged in `portfolio-log.md` once decided so future engineers see the rationale.

## Required scopes + Info.plist usage descriptions

When the development build is generated, `app.json` must declare the HealthKit entitlement and `Info.plist` must include human-readable usage descriptions for each requested scope. The user sees these strings in the iOS HealthKit permission sheet.

```json
{
  "expo": {
    "ios": {
      "entitlements": {
        "com.apple.developer.healthkit": true,
        "com.apple.developer.healthkit.access": []
      },
      "infoPlist": {
        "NSHealthShareUsageDescription": "NUTRISENSE는 회복 상태를 해석하기 위해 수면, 심박수, 안정시 심박수, HRV, 운동 기록을 읽습니다. 이 정보는 기기와 본인의 보안 저장소에서만 처리되며 다른 사람과 공유되지 않습니다.",
        "NSHealthUpdateUsageDescription": "NUTRISENSE는 HealthKit에 데이터를 쓰지 않습니다. 이 권한은 시스템 요구사항이며 사용되지 않습니다."
      }
    },
    "plugins": [
      ["@kingstinct/react-native-healthkit", {
        "healthSharePermission": "NUTRISENSE는 회복 상태를 해석하기 위해 수면, 심박수, 안정시 심박수, HRV, 운동 기록을 읽습니다."
      }]
    ]
  }
}
```

The exact plugin block depends on the chosen package's documentation; verify against the package readme before committing.

## Step-by-step transition

### Step 1 — Install dev-client + HealthKit package

```bash
cd nutriSenseApp
npx expo install expo-dev-client @kingstinct/react-native-healthkit
```

Verify:
- `package.json` lists both packages.
- `npx expo prebuild --no-install` runs without error (dry-run native config generation).

### Step 2 — Update `app.json` with entitlements + usage descriptions

Add the block above. Verify:
- `npx expo config --type prebuild` shows the entitlement under `ios.entitlements`.
- Usage descriptions appear under `ios.infoPlist`.

### Step 3 — Generate the development build

```bash
# Cloud build (recommended for team)
npx eas build --profile development --platform ios

# Or locally if you have Xcode + Apple Developer account configured
npx expo run:ios --device
```

Verify:
- Build completes without errors.
- The development build installs on a real iPhone or simulator.
- Tapping the app shows the dev-client splash, not Expo Go.

### Step 4 — Implement the HealthKit permission flow

A new screen at `app/healthkit-permission.tsx` (or similar) requests scopes and routes to:
- `granted`: continue to Home (Today's recovery)
- `partial`: show "some signals are missing — recovery accuracy improves once X is enabled"
- `denied`: show "we can't read recovery data without HealthKit access. You can still use stack analysis."

Verify:
- All three branches render real screens (no placeholder).
- iOS Settings → Privacy → Health correctly reflects the granted scopes after the flow.
- Toggling a scope off in iOS Settings does NOT crash the app on next open.

### Step 5 — Mobile-side per-day rollup

The mobile app reads HealthKit samples and rolls up to per-day values BEFORE POSTing to the backend. The backend never sees per-minute samples.

Reference contract: `docs/product/wearable-recovery-spec.md` § "Per-user baseline" + "Failure modes".

Initial rollup window: 28 days back (so baselines have data on day 1).

### Step 6 — Backend ingest endpoint

`POST /v1/wearable/rollups` receives the rollup payload. Backend stores in `wearable_daily_metrics` (B011 migration). See `pipeline-contract.md` § "Recovery / wearable stream" for the full contract.

## Verification checklist (B010 exit criteria)

- [ ] `expo-dev-client` + chosen HealthKit package installed
- [ ] `app.json` has the HealthKit entitlement + Korean usage descriptions
- [ ] Development build runs on a real iPhone with the dev-client menu visible
- [ ] Permission flow has working granted / partial / denied screens
- [ ] HealthKit-revoked path doesn't crash the app
- [ ] Mobile-side rollup produces a JSON payload that matches the `Wearable Data Agent` input contract
- [ ] `Info.plist` usage descriptions appear in the iOS HealthKit permission sheet
- [ ] Decision rationale logged in `portfolio-log.md`

## Risks + mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| Apple rejects HealthKit usage description as too vague | Medium | Keep usage strings specific; mention "회복 상태 해석" not "건강 모니터링" |
| Native build flake on EAS | Medium | Local `expo run:ios` as fallback; verify CI on first release |
| HealthKit scope changes require new App Store review | High | Lock scope set at first-open; expansion goes through release planning |
| Cross-device sync (Watch off-wrist for hours) produces stale data | Medium | Surface "Last synced" timestamp; defer to Apple's HealthKit ordering |
| Android users expect parity | High (UX) | Clear empty state on Android: "Apple Watch / Apple Health is required for recovery features. Stack analysis works without it." |

## What this does NOT cover

- **Garmin / Strava / Whoop adapters** — explicitly out of first-open scope. Add a separate spec when prioritized.
- **Real-time Watch integration** (e.g. live HR during a workout) — out of scope.
- **HealthKit write paths** — we are read-only. Even though `NSHealthUpdateUsageDescription` is required, we never write.

## References

- `docs/product/wearable-recovery-spec.md` — signal taxonomy, baseline windowing, retention rules
- `.claude/agents/wearable-data-agent.md` — agent ownership of the ingest path
- `.claude/state/blockers.json` — B010 entry
- Expo dev client guide: https://docs.expo.dev/development/introduction/
- @kingstinct/react-native-healthkit: https://github.com/kingstinct/react-native-healthkit
