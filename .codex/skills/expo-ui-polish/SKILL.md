---
name: expo-ui-polish
description: Polish Expo and React Native UI—layout, theming, accessibility, and performance—aligned with existing app patterns.
---

# Expo UI polish

Use this skill when editing screens, navigation, or shared components in `nutriSenseApp/`. The `v0-nutrisense-ui-design/` Next.js project is a design reference only — read it for visual intent, implement in React Native.

## Before changing UI

1. Read nearby screens and shared components in `nutriSenseApp/`; match spacing, typography, and naming.
2. Identify the design tokens or style helpers already in use (`constants/`, theme objects, etc.).
3. Check `v0-nutrisense-ui-design/` for design intent only — never copy JSX or web-only patterns.

## Checklist

- **Layout**: Safe areas (`SafeAreaView` / `useSafeAreaInsets`), scroll behavior, `KeyboardAvoidingView` for input screens.
- **Touch targets**: Minimum 44×44pt (iOS) / 48×48dp (Android); disabled/loading states visually distinct.
- **Accessibility**: `accessibilityLabel` on all icon-only controls; contrast 4.5:1 body, 3:1 large text.
- **Lists**: `FlatList` or `FlashList` for supplement and ingredient lists; no unbounded renders.
- **Images**: Supplement label images need loading placeholders and failure fallbacks.
- **Navigation**: Route params typed or validated; back gesture matches platform expectations.
- **OCR review screen**: Always render Edit, Retake, and (where applicable) Pick-from-suggestions. Never hide these.

## NUTRISENSE-specific

- Confidence indicators on OCR results: consistent visual pattern (color + label) across all review screens.
- "Needs review" copy is calm: "일부 성분을 확인해주세요" not "Error: OCR failed."
- Analysis result cards (reduce / keep / consider adding) use consistent iconography — agree on palette, stick to it.
- Health copy on analysis screens passes safety-copy-review before shipping.

## Done when

Change is visually consistent with sibling screens, works on iOS and Android (simulator or device), and OCR review affordances are present when the screen involves label data.
