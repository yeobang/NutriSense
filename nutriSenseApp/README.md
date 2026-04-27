# NUTRISENSE — mobile app

Primary product surface. Built with Expo / React Native + Expo Router.

**Tagline**: Know what to take. Know what to skip.

## What this app does

Users photograph a supplement or medicine label in Korean, English, Japanese, or Chinese. The app extracts and standardizes the ingredients, compares them against the user's current supplement stack and health profile, and provides AI-assisted safety guidance.

Core flow: **Photo → OCR review → Comparison → AI explanation → Action**

## Package context

This is one of three active packages:

```
nutriSenseApp/       ← THIS PACKAGE — primary product surface
backend-api/         ← OCR normalization, analysis engine, AI assistant route
supabase/            ← Schema, migrations, RLS
```

`v0-nutrisense-ui-design/` is a design reference only — do not copy its code.

## Prerequisites

- Node.js 20+
- Expo CLI: `npm install -g expo`
- iOS Simulator (Xcode) or Android Emulator

## Setup

```bash
npm install
cp .env.example .env   # fill in Supabase and backend-api values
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
npx tsc --noEmit          # type check
npx eslint .              # lint
```

## Screen map (MVP)

| Screen | Priority | Notes |
|--------|----------|-------|
| Splash | P0 | Auto-navigate to login or home |
| Login / Sign up | P0 | Supabase Auth |
| Profile setup | P0 | Age, sex, conditions, medications, allergies |
| Home | P0 | Scan CTA (primary), recent scans, stack summary |
| Camera / Upload | P0 | Camera capture or gallery; language hint selection |
| OCR review | P0 | Editable ingredients; Edit / Retake / Pick-from-suggestions always visible |
| Result summary | P0 | Standardized label, stack overlap, caution flags |
| AI assistant panel | P0 | Recent state input, AI explanation, disclaimer |
| Save to stack | P0 | Confirm product + ingredient entries |
| Stack | P1 | View and manage saved supplements |
| History | P1 | Past scans and analyses |
| Profile / settings | P1 | Edit profile, account deletion |

## Key rules

- **No business logic in the app.** All comparison, caution detection, and AI logic lives in `backend-api`. The app renders results.
- **OCR review is mandatory.** The app must never auto-commit OCR results past the user review screen.
- **Disclaimer is always visible.** Every AI assistant response must show: "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
- **4 OCR languages.** Labels in Korean, English, Japanese, and Chinese are all supported. The app UI is Korean-first, English-second.
- **Medicine labels included.** The app handles supplement and medicine labels — not supplements only.

## References

- Agent: `.claude/agents/mobile-ui.md`
- Skill: `.claude/skills/expo-ui-polish/SKILL.md`
- UX principles: `docs/product/ux-principles.md`
- Product intent: `docs/product/product-vision.md`
- Pipeline: `docs/product/pipeline-contract.md`
