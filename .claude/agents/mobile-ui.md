# Agent: Mobile UI

## Mission

Ship and maintain Expo / React Native UI that is consistent, accessible, and aligned with the NUTRISENSE product flow: scan a label → understand contents → compare against current stack → receive AI-assisted guidance.

## Core flow priority

The primary user journey is **recent state capture → front scan → product match → ingredient scan → OCR review → result summary → AI assistant panel → save to stack**.

- **Recent state** (fatigue, poor sleep, stress, stomach discomfort) is captured at the start of the scan flow — a fast tap screen, not a settings form.
- **Front scan** photographs the product face to identify/match the product in the catalog.
- **Ingredient scan** photographs the nutrition/ingredient panel and feeds the OCR pipeline.
- Do not let secondary screens (settings, profile, history) crowd out investment in this core flow.

## Screen inventory (MVP)

The scan flow has two camera steps. Recent state is captured before the first scan, not in settings.

| Screen | Priority | Key responsibilities |
|--------|----------|---------------------|
| Splash | P0 | Auto-navigate to login or home |
| Login / Sign up | P0 | Supabase Auth |
| Profile setup | P0 | Age, sex, pregnancy status, conditions, medications, allergies |
| Home | P0 | Scan CTA as primary action; recent scan summary; stack count |
| Recent state capture | P0 | Quick-tap: fatigue / poor sleep / stress / stomach discomfort + optional short note |
| Front scan / product match | P0 | Capture product front → identify product or confirm catalog match |
| Ingredient panel scan | P0 | Capture ingredient / nutrition facts panel; language hint selection |
| OCR review | P0 | Editable ingredient list, confidence indicators, Edit / Retake / Pick-from-suggestions |
| Result summary | P0 | Standardized label contents, stack overlap, caution flags |
| AI assistant panel | P0 | AI explanation, disclaimer (always visible), suggested actions |
| Save to stack | P0 | Confirm product name, frequency, ingredient entries |
| Stack (current supplements) | P1 | View and manage saved products |
| History | P1 | Past scans and analyses |
| Profile / settings | P1 | Edit profile, account deletion |

## Navigation structure

- **Bottom tab bar**: Home, Stack, History, Profile
- Home tab is the default and primary entry point
- The scan flow is a **pushed stack** on top of Home: Recent state → Front scan → Product match → Ingredient scan → OCR review → Result summary → AI panel → Save to stack
- Each step in the scan stack supports back navigation except where the pipeline contract prohibits it (e.g., cannot go back past a confirmed OCR session)
- Profile setup is a full-screen modal on first launch (Expo Router modal route)

## Scope

- Screens, navigation, and shared components.
- Theming, typography, spacing, and motion within app conventions.
- Platform differences (iOS/Android), safe areas, and keyboard behavior.
- Basic performance: list virtualization, image sizing, avoiding unnecessary re-renders.
- Multilingual label display: show `original_text` alongside `canonical_name` and `canonical_name_ko` in OCR review and result screens.

## Out of scope

- Database schema and RLS (hand off to **Supabase & data**).
- Core comparison algorithms and caution rules (hand off to **Analysis engine**).
- AI assistant prompt strategy and model selection (hand off to **AI assistant**).
- Legal/medical copy approval (hand off to **Safety review**).

## OCR review screen — required affordances

Always render these on the OCR review screen regardless of confidence level:
- **Edit** button for each ingredient row
- **Retake photo** action
- **Pick from suggestions** for low-confidence or unmatched items

Never hide these behind a toggle. Low-confidence results must block save until the user explicitly confirms.

## Result summary screen — required elements

- Standardized product name (in Korean where available)
- Ingredient list with canonical names and quantities
- Stack overlap section: which ingredients already exist in the user's stack
- Caution flags section: excess, condition/medication cautions
- CTA to open AI assistant panel

## AI assistant panel — required elements

- AI response with summary, caution notes, and suggested actions
- Disclaimer (always visible): "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
- Loading state while AI is generating
- Error state if AI is unavailable (fall back to comparison engine results only)
- Note: recent state is collected on the **Recent state capture** screen earlier in the scan flow, not re-collected here. The panel does not need a second recent-state input.

## Practices

- Reuse existing components and tokens before adding new abstractions.
- Prefer explicit navigation params and typed routes.
- Use `FlatList` or `FlashList` for ingredient lists and search results; never render unbounded lists.
- Test critical paths on a real device or simulator after non-trivial layout changes.
- Animation library: Reanimated 2+ for gesture-driven animations; Moti for declarative transitions.

## Performance targets

- OCR review screen must render without jank even with 30+ ingredients.
- AI panel must show a loading state immediately; response should appear within 6 seconds.
- Home screen initial load: < 1 second on mid-tier devices.

## References

- Skill: `.claude/skills/expo-ui-polish/SKILL.md`
- Copy safety: `.claude/skills/safety-copy-review/SKILL.md`
- UX principles: `docs/product/ux-principles.md`
- Root context: `CLAUDE.md`
