---
name: expo-ui-polish
description: Polish Expo and React Native UI—layout, theming, accessibility, and performance—aligned with the NUTRISENSE scan-to-understand-to-act flow and mobile-first principles.
---

# Expo UI polish

Use this skill when editing screens, navigation, or shared components in `nutriSenseApp/`. The `v0-nutrisense-ui-design/` Next.js project is a design reference only — read it for visual intent, implement everything in React Native.

## Before changing UI

1. Read nearby screens and shared components in `nutriSenseApp/`; match spacing, typography, and naming.
2. Identify the design tokens or style helpers already in use (`constants/`, theme objects, etc.).
3. Check `v0-nutrisense-ui-design/` for visual intent only — never copy JSX or web-only patterns.
4. Confirm whether the change touches the primary flow: camera → OCR review → result summary → AI panel. If yes, apply extra care.

## Core flow priority

The scan → OCR review → result summary → AI assistant panel flow is the highest-priority surface. Any change that touches this flow must be reviewed on both iOS and Android before marking complete.

## Checklist

- **Layout**: Safe areas (`SafeAreaView` / `useSafeAreaInsets`), scroll behavior, keyboard avoidance (`KeyboardAvoidingView`) for inputs.
- **Touch targets**: Minimum 44×44pt (iOS) / 48×48dp (Android); disabled/loading states visually distinct.
- **Accessibility**: `accessibilityLabel` on all icon-only controls (camera shutter, delete, edit, info); contrast 4.5:1 body, 3:1 large text.
- **Lists**: `FlatList` or `FlashList` for ingredient lists and search results; never render unbounded lists. Ingredient lists can be 30+ rows — virtualization is required.
- **Images**: Supplement label images need loading placeholders and failure fallbacks.
- **Navigation**: Route params typed or validated; back behavior matches platform expectations (gesture on iOS).
- **OCR review screen**: Always render Edit, Retake, and Pick-from-suggestions affordances — never hide these behind a toggle.

## NUTRISENSE-specific patterns

### OCR review screen
- Show `original_text` (raw OCR) alongside `canonical_name_ko` and `canonical_name` (standardized names) for each ingredient row — let the user verify the mapping.
- Confidence indicators use a consistent visual pattern (color + badge label): High (green) / Needs review (orange) / Low (red with force-edit block).
- Unmatched ingredients show: "인식되지 않은 성분입니다. 직접 입력하거나 건너뛰세요."
- Low-confidence rows must visually block the save action for those rows specifically.

### Result summary screen
- Lead with the product name (Korean where available, then English canonical name).
- Show ingredient list with canonical Korean names, quantities, and units.
- Stack overlap section must be visually distinct from the ingredient list — use a clear section header.
- Caution flags section must be visually prominent (not buried) — use a warning color and icon.

### AI assistant panel
- Recent state quick-input: tappable chips (피로 / 수면 부족 / 스트레스 / 소화 불편) + optional text. Max one tap to submit recent state.
- AI response loads incrementally if possible (streaming); show a pulsing placeholder during generation.
- Disclaimer is always visible at the bottom of the AI response, not hidden behind scroll: "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
- If AI is unavailable, show: "AI 설명을 불러올 수 없습니다. 아래 분석 결과를 참고해주세요." with the comparison engine results visible below.

### Health copy rules
- Use "~할 수 있습니다" over "~합니다" for any health-outcome statement.
- Avoid: "치료", "진단", "보장", "임상 검증"
- Every caution flag must include: "전문가와 상담하세요" as a suggested action.
- Run `.claude/skills/safety-copy-review/SKILL.md` before committing any new or changed health-related copy.

### Analysis result cards
- Reduce / Keep / Consider Adding / Unclassified use consistent iconography and color palette — agree once, reuse everywhere.
- Caution flags (CONDITION_CAUTION, MEDICATION_CAUTION, PREGNANCY_CAUTION) use a distinct visual treatment from classification results.

## Animation

- Use **Reanimated 2+** for gesture-driven animations (swipe to retake, ingredient row editing).
- Use **Moti** for declarative transitions (screen enter/exit, loading states).
- Keep animations under 300ms for interactive elements; loading states can use a looping animation.

## Done when

The change is visually consistent with sibling screens, works on both iOS and Android (simulator or device) for the flows you touched, OCR review affordances are present if the screen involves label data, and all health-related copy passes the safety review checklist.
