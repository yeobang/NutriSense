---
name: expo-ui-polish
description: Polish Expo and React Native UI - layout, theming, accessibility, and performance - aligned with the NUTRISENSE wearable-data-first recovery + supplement-stack flow.
---

# Expo UI polish (Gemini)

Use this skill when polishing mobile UI in `nutriSenseApp/`. Post 2026-05-04 pivot the priority surfaces are HealthKit permission, today's recovery, recovery detail, AI Condition Assistant panel, evidence card detail, and supplement stack management — with the OCR sub-feature screens preserved.

**Canonical body**: [`.claude/skills/expo-ui-polish/SKILL.md`](../../../.claude/skills/expo-ui-polish/SKILL.md). Read that file for component reuse rules, theme tokens, accessibility checklist.

## Trigger
- Implementing or revising any first-open screen (see `ux-principles.md` screen inventory)
- HealthKit permission UX (granted / partial / denied paths)
- Recovery summary or recovery detail screen
- AI Condition Assistant panel
- Evidence card detail screen
- Stack management screens
- OCR sub-feature screens (front scan / ingredient panel / OCR review)

## Always
- Reuse shared components and tokens before adding new abstractions
- Loading / empty / error / "not enough data yet" states on every screen
- Animation consistency (Reanimated 2+ / Moti)
- 44×44pt touch targets, 4.5:1 contrast for body text
- Test on a real iPhone (HealthKit cannot be tested in Expo Go)
