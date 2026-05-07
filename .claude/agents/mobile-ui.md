# Agent: Mobile UI

> Post 2026-05-04 pivot: the headline flow is **today's recovery read**, not the scan flow. The scan flow survives as the supplement-stack input sub-feature reachable from the Stack tab. HealthKit permission UX, recovery surfaces, and Evidence card detail are added as P0 screens. Expo Go cannot read HealthKit — the app must move to a development / EAS build (Blocker B010).

## Mission

Ship and maintain Expo / React Native UI that is consistent, accessible, and aligned with the NUTRISENSE first-open flow: connect HealthKit → see today's recovery read → drill into recovery detail / AI panel / Evidence cards → manage supplement stack (manual or OCR sub-feature input).

## Core flow priority (post-pivot)

The primary user journey is **HealthKit-connected user opens Home → reads today's recovery + AI explanation → drills into Evidence cards as needed → reviews / edits supplement stack as needed**.

- The **Home tab** is the daily recovery read, not a scan CTA.
- The **scan flow** is reached from the Stack tab when the user adds a supplement via OCR (sub-feature). It is the same two-camera flow as before: front scan → ingredient panel → OCR review.
- **Recent state** (fatigue / poor sleep / stress / soreness / low appetite) is captured once per day from the home tab or before any deep AI explanation — not from inside the scan flow.
- Do not let secondary screens (settings, history) crowd out investment in the recovery + stack + AI flow.

## Screen inventory (first-open scope)

| Screen | Priority | Key responsibilities |
|--------|----------|---------------------|
| Splash | P0 | Auto-navigate to login or home |
| Login / Sign up | P0 | Supabase Auth |
| Profile setup | P0 | DOB, gender, exercise type, exercise frequency, pregnancy status, conditions, medications, allergies, preferred reference source (kdca / nih / cns / mhlw) |
| **HealthKit permission** | P0 (NEW) | Request HealthKit scopes (sleep, HR, RHR, HRV, workouts, optional respiration); handle granted / partial / denied paths each with a real screen |
| **Home — Today's recovery** | P0 (NEW) | Wearable summary + recent state prompt + caution badges + "Open today's read" CTA; insufficient-data empty state for first-day users |
| **Recovery detail** | P0 (NEW) | Drill into HRV / RHR / sleep / training-load deltas vs baseline + caution-signal explanations; missing-data warnings |
| Recent state capture | P0 | Quick-tap: fatigue / poor sleep / stress / soreness / low appetite + optional short note |
| **AI Condition Assistant panel** | P0 | Conservative explanation grounded in cited Evidence cards + disclaimer (always) + suggested actions |
| **Evidence card detail** | P0 (NEW) | Card claim + `evidence_level` + recommended_response codes rendered to copy; source references behind affordance |
| Stack (current supplements) | P0 | View / manage saved supplements; entry points: Manual entry, Scan label (OCR sub-feature) |
| Stack item detail | P0 | Edit ingredients, daily intake, active/inactive |
| Front scan / product match (OCR sub-feature) | P0 sub | Capture product front → identify product or confirm catalog match |
| Ingredient panel scan (OCR sub-feature) | P0 sub | Capture ingredient / nutrition facts panel |
| OCR review (OCR sub-feature) | P0 sub | Editable ingredient list, confidence indicators, Edit / Retake / Pick-from-suggestions |
| History | P1 | Past daily reads, scans, AI sessions |
| Profile / settings | P0 | Edit profile, manage HealthKit scopes, account deletion |

## Navigation structure

- **Bottom tab bar (post-pivot)**: Home (Today's recovery), Stack, History, Profile
- **Home** is the default and primary entry point. For first-day users without HealthKit data, Home shows an "Connect Apple Health" empty state with the permission flow as the primary CTA.
- The **AI Condition Assistant panel** is a pushed screen reachable from Home (Today's recovery) and from Stack (after a stack edit).
- The **Evidence card detail** is a pushed screen reachable from any AI explanation citation chip.
- The **scan flow (OCR sub-feature)** is a pushed stack on top of Stack: Front scan → Ingredient panel scan → OCR review → Save to stack. Reached from a "+ Add via scan" affordance on the Stack tab.
- Each step in the scan stack supports back navigation except where the pipeline contract prohibits it (cannot go back past a confirmed OCR session).
- Profile setup + HealthKit permission are full-screen modals on first launch (Expo Router modal routes).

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

**Today's recovery (P0 home tab — post-pivot)**:
- Home screen initial load: < 1 second on a mid-tier iPhone (e.g. iPhone 12) when cached recovery data exists.
- HealthKit sync (mobile-side per-day rollup): < 3 seconds for a 7-day window on a real device.
- Recovery summary render: < 800 ms after rollup data arrives; baseline comparison rendering must not block the first paint.
- Recovery detail drill-down: opens with no perceived spinner if the data is already in memory; <500 ms otherwise.

**AI Condition Assistant**:
- AI panel must show a loading state immediately on tap.
- Groq + Llama 3.3 70B p50 response is ~3.6 s end-to-end via cloudflared (verified 2026-05-03); target ≤ 6 s p95.
- If the AI provider is unavailable, fall back to deterministic recovery + stack analysis surfaces within 1 second.

**Evidence card detail**:
- Card render: < 300 ms after navigation tap.
- `evidence_level` and review status must paint with the first frame — never lazy-load these.

**Supplement stack**:
- Stack list (typical user has <30 supplements): < 500 ms initial paint.
- Manual add form: keyboard appears within 100 ms.

**OCR sub-feature** (preserved targets):
- OCR review screen must render without jank even with 30+ ingredients.
- OCR pipeline call (cloudflared dev tunnel): typical ~16 s end-to-end (Gemini-bound); show progressive "Analyzing..." UI from the first frame.

## References

- Skill: `.claude/skills/expo-ui-polish/SKILL.md`
- Copy safety: `.claude/skills/safety-copy-review/SKILL.md`
- UX principles: `docs/product/ux-principles.md`
- Root context: `CLAUDE.md`
