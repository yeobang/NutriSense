# NUTRISENSE — mobile app

Primary product surface. Built with Expo SDK 54 + React Native + Expo Router.

**Tagline**: Today's recovery, your stack, one read.

## What this app does

Reads the user's Apple Watch / Apple Health recovery data (sleep, HR, resting HR, HRV, workouts), takes their current supplement stack, layers in profile / conditions / medications / recent subjective state, and produces a conservative, evidence-grounded daily read of how the body is doing today and which stack items deserve a second look.

OCR remains as a sub-feature — multilingual (KR / EN / JP / CN) supplement-label scanning is the fast path for stack input, **not** the front door.

## Core flow

```
Connect Apple Health → Build / edit stack (manual or OCR)
  → (Optional) recent state → Open today's read
      Recovery analysis + Stack analysis + Evidence cards + Profile context
        → AI Condition Assistant: conservative summary + next steps + disclaimer
```

## Package context

```
nutriSenseApp/   ← THIS PACKAGE — primary product surface
backend-api/     ← Recovery engine, evidence service, OCR pipeline, AI assistant
supabase/        ← Schema + migrations + RLS
```

`v0-nutrisense-ui-design/` is design reference only — do not copy its code.

## Prerequisites

- Node.js 20+
- Expo CLI: `npm install -g expo`
- iOS Simulator (Xcode) for HealthKit work, Android Emulator otherwise
- For real wearable data: see "HealthKit dev build (B010)" below

## Setup

```bash
npm install
cp .env.example .env   # fill in Supabase + backend-api values
npx expo start
```

Required environment variables (in `.env`):

| Variable | Purpose |
|----------|---------|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous key |
| `EXPO_PUBLIC_BACKEND_API_URL` | backend-api base URL (e.g. `http://localhost:8000`) |

## Running

```bash
npx expo start            # start Metro bundler
npx expo start --ios      # open iOS simulator
npx expo start --android  # open Android emulator
npm test                  # Jest — 22 suites / 160 tests, --maxWorkers=1 --forceExit
npx tsc --noEmit          # type check
npx eslint .              # lint
```

## Screen map

| Screen | Status | Notes |
|--------|--------|-------|
| Splash / index | shipped | Auto-navigate to login or tabs |
| Login / Sign up | shipped | Supabase Auth — sign-up routes to profile-setup, sign-in to tabs |
| Onboarding | shipped | 4-slide intro carousel |
| Profile setup | shipped | Age / sex / pregnancy / conditions / medications / allergies / reference source |
| HealthKit permission | scaffold (B010) | granted / partial / denied paths; native call swap pending dev build |
| Recent state capture | shipped | fatigue / poor sleep / stress / soreness / low appetite + custom note |
| Front scan (OCR step 1) | shipped | Product front photo → ScanContext |
| OCR review (OCR step 2) | shipped | Capture + ready states; Edit / Retake / Pick-from-suggestions all visible |
| Result summary | shipped | 6-section today's-read with AI assistant + disclaimer |
| Add supplement | shipped | Chooser: 라벨 스캔 + 직접 입력; primary path is manual |
| Tabs / dashboard | shipped | Empty state hides fabricated numbers; CTAs route correctly |
| Tabs / supplements | shipped | Stack list with name search + skeletons |
| Tabs / analysis | shipped | Empty CTA + queued placeholder; real engine output pending |
| Tabs / settings | shipped | Profile + 4-language switcher + notifications |
| Nutrient detail | demo | Static Vitamin D screen; pending real-data swap |
| Report preview | demo | Consultation-style mock; pending real-data swap |

## Key rules

- **No deterministic logic in the app.** Recovery, comparison, caution detection, AI grounding all live in `backend-api`. The app renders results.
- **AI output never appears without the disclaimer.** Every AI surface must show: `"이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."`
- **Conservative by default.** "may", "consider", "review with"; never "this means". Korean tone is `"~할 수 있습니다"` over prescriptive claims.
- **OCR review is mandatory.** Never auto-commit OCR results past the user review screen.
- **Per-day rollups only.** The app never POSTs per-minute HealthKit samples to the backend — only per-day rollups (sleep hours, RHR median, HRV SDNN, training load proxy, etc.).
- **4 OCR languages.** Labels in Korean, English, Japanese, and Chinese all supported. UI is Korean-first.
- **Supplement + medicine labels.** The app handles both — not supplements only.

## HealthKit dev build (B010)

The HealthKit native module is currently stubbed (`lib/healthkit.ts` returns `'unavailable'` for every scope until the dev build ships). `app.json` already has the entitlement + Korean usage descriptions ready.

To run on a real iPhone with a paired Apple Watch:

```bash
npx expo install expo-dev-client @kingstinct/react-native-healthkit
eas init
eas build --profile development --platform ios   # ~15-25 min, install via QR
npx expo start --dev-client
```

Then swap the stub bodies in `lib/healthkit.ts` (`requestHealthKitScopes` + `readDailyRollup`) to real native calls — the signatures are stable, no other file needs to change.

Full step-by-step: [`docs/product/healthkit-dev-build.md`](../docs/product/healthkit-dev-build.md).

## Testing

22 Jest suites / 160 tests covering: auth + onboarding, all 4 tabs, OCR flow (capture + ready), result summary screen (incl. AI disclaimer invariant), profile setup, recent state capture, HealthKit permission + classify, storage / backend-api HTTP client, dashboard / profile / result-summary helper modules.

```bash
npm test                  # run all suites (uses --maxWorkers=1 --forceExit)
npx jest <pattern>        # single suite
```

## References

- Agent: [`.claude/agents/mobile-ui.md`](../.claude/agents/mobile-ui.md)
- Skill: [`.claude/skills/expo-ui-polish/SKILL.md`](../.claude/skills/expo-ui-polish/SKILL.md)
- UX principles: [`docs/product/ux-principles.md`](../docs/product/ux-principles.md)
- Product intent: [`docs/product/product-vision.md`](../docs/product/product-vision.md)
- Wearable spec: [`docs/product/wearable-recovery-spec.md`](../docs/product/wearable-recovery-spec.md)
- Pipeline: [`docs/product/pipeline-contract.md`](../docs/product/pipeline-contract.md)
- Release criteria: [`docs/product/release-criteria.md`](../docs/product/release-criteria.md)
