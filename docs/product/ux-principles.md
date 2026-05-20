# UX principles

<!-- Update when: a new primary flow is added, platform targets expand, or brand tone shifts. -->

Guidelines for the NUTRISENSE mobile app (`nutriSenseApp/`). The `v0-nutrisense-ui-design/` Next.js project is a design reference — these principles govern actual implementation.

## Platform and language decisions

- **Platform**: iOS and Android. Web is secondary and not in MVP scope.
- **Primary language**: Korean. English is the secondary language. Japanese and Chinese are supported for OCR input but the UI defaults to Korean/English.
- **Dark mode**: Post-MVP. Not required at launch.
- **Tablet / iPad**: Not in scope for MVP.
- **Animation library**: Reanimated 2+ for gesture-driven animations; Moti for declarative transitions.

---

## 1. Mobile-first, wearable-first (post-pivot)

> Post 2026-05-04 pivot. Photo-first was the prior philosophy; the home tab now centers on the daily recovery read, and the scan flow is reached from the supplement-stack input path.

The fastest path to value is **today's recovery read**. Apple HealthKit data flows in automatically; the user lands on a screen that already has an answer.

- The home screen's primary content is **"오늘의 회복 (Today's recovery)"** — a wearable-derived recovery summary plus the user's stack and a single AI-explained read.
- The home screen's primary action is **"Open today's read"** for users with HealthKit + ≥7 days of history. For first-day users (insufficient data), the primary action is **"Connect Apple Health"** with a clear empty state.
- The supplement-stack input path is reached from the Stack tab (or via a deep link from a recovery surface that suggests reviewing the stack). Adding a supplement offers two equal paths: **Manual entry** and **Scan label (OCR)** — neither is the headline.
- The scan flow remains a two-step flow when used: front-of-product → ingredient panel → OCR review. Do not collapse the steps.
- Camera tap → capture → review should feel immediate. Minimize steps between opening the OCR sub-feature and confirming the parsed ingredients.
- Recent state (fatigue, poor sleep, stress, soreness, low appetite) is captured **either** at the top of the home tab (one daily prompt) **or** before any deep AI explanation, whichever is sooner. It is no longer attached to the scan flow.

## 2. Understand first, optimize second

Before suggesting any change to training, lifestyle, or supplement stack, first explain today's body picture.

- The first surface shows the recovery summary against the user's own baseline, with explicit uncertainty.
- The supplement stack analysis appears after the recovery picture, framed as "here is how your stack lines up with today's read".
- Don't lead with a score badge. Lead with "your sleep is shorter than usual" or "your HRV looks like a typical weekday".

## 3. Actionable output, low cognitive load

Every "today's read" surface must answer exactly:
1. How does my body look today?
2. What might explain it?
3. Does my supplement stack overlap or stand out?
4. Should I be cautious?
5. What can I check next?

- One primary call to action per screen.
- Long forms break into steps with visible progress; safe back navigation always available.
- No complex dashboards. The wearable + stack + AI explanation flow is the product.
- Ingredient lists can be long — virtualize them. Never render unbounded lists.

## 4. Sport × level adaptive language

> Added 2026-05-20. NutriSense serves runners, cyclists, swimmers, gym users, and general active people across all experience levels. The core signals are universal; the language adapts. See `docs/product/sport-persona-system.md` for the full matrix.

- **수치보다 의미 우선** — 입문자에게 "HRV 42ms" 대신 "심박 리듬이 약간 불규칙해요". 수치는 탭하면 보여준다.
- **종목 언어로 번역** — "Pa:Hr 개선" → 달리기 사용자에게는 "같은 심박에서 더 빠르게 달리고 있어요"
- **레벨에 따른 깊이** — 입문자는 1줄 답변 + 격려. 경쟁 레벨은 수치 + 맥락 + 예측.
- **진단 금지 원칙 유지** — 종목과 레벨 무관하게 "참고용입니다" 프레임. 의료 언어 불가.
- **격려와 정직의 균형** — 입문자에게 쉬라는 말도 "오늘 쉬면 내일 더 잘 달릴 수 있어요"로.

온보딩에서 수집하는 것:
- 주 종목 (복수 선택 가능)
- 경험 레벨 (가끔 / 꾸준히 / 구조적 훈련 / 대회 준비)
- 목표 (선택) — 대회 날짜, 체력 목표 등

## 5. Progressive disclosure (시간축 레이어)

> Added 2026-05-20. Today's answer is the entry point. Time-axis context (trajectory, peak timing, goal proximity) surfaces as a second layer — never forced, always accessible.

- **Layer 1 — 오늘**: 홈 화면. 훈련 판단 + 이유 1줄 + 스택 상태. 모든 사용자가 매일 보는 것.
- **Layer 2 — 궤적**: 홈 궤적 카드. 지금 어디 가고 있는지. 4주 트렌드 방향 + 피크 타이밍 힌트.
- **Layer 3 — 심층**: 피트니스 트렌드 드릴다운. 종목별 지표 + 목표 대비 현재 위치.

레이어 간 이동은 탭 한 번. 홈은 항상 Layer 1이 기본. 강제 스크롤 없음.

## 4. OCR is probabilistic — design for recovery, not perfection

- Always surface **Edit**, **Retake photo**, and **Pick from suggestions** on OCR review screens.
- Show a confidence indicator or "Needs review" state. Errors are recoverable, not failures.
- Never auto-accept low-confidence results. Always pause for user confirmation.
- Low-confidence copy example: "일부 성분을 정확히 인식하지 못했습니다. 직접 확인해주세요."
- Do not alarm. Frame as "please review" not "error" or "failed."

## 5. Multilingual label support (sub-feature) — UX implications

Multilingual OCR is a stack-input convenience, not the identity. The UX must still handle KR/EN/JP/CN labels gracefully when the user invokes the OCR sub-feature.

- After OCR, always show the **original extracted text** alongside the **standardized name** so the user can verify the mapping.
- When an ingredient name cannot be mapped to a canonical name, display: "인식되지 않은 성분입니다. 직접 입력하거나 건너뛰세요." and offer manual input.
- The UI itself remains in Korean (or the user's app language). Only the extracted label content reflects the original label language.
- Language selection hint before scan is optional; auto-detect is the default.

## 6. Language safety in copy

- Health-related strings must not make absolute claims or imply diagnosis/treatment.
- Preferred patterns:
  - "~할 수 있습니다" (may) over "~합니다" (will) for health outcomes
  - "전문가와 상담하세요" for anything clinical
  - "참고용입니다" framing for AI responses and caution flags
  - Avoid: "치료", "진단", "보장", "임상 검증"
- AI assistant responses must include: "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
- Run `.claude/skills/safety-copy-review/SKILL.md` before committing new or changed health strings.

## 7. Accessibility and platform norms

- Meaningful `accessibilityLabel`s for all icon-only controls (camera shutter, delete, edit, info).
- Touch targets: minimum 44×44pt (iOS) / 48×48dp (Android).
- Text contrast: minimum 4.5:1 for body text, 3:1 for large text.
- Test on real iOS and Android devices before shipping non-trivial layout changes.

## 8. Visual consistency

- Reuse shared components and theme tokens before creating new abstractions.
- New screen patterns must match at least one sibling screen in spacing, typography, and color usage.
- Use `v0-nutrisense-ui-design/` for visual intent only; adapt for React Native, never copy JSX directly.
- Confidence indicators on OCR results use a consistent visual pattern (color + label) — define once, reuse across all label review screens.

## 9. Offline and degraded states

- Core flows (viewing saved supplements, reading cached recovery + analysis results) should work offline or show a meaningful error.
- HealthKit sync requires permission and a recent OS sync; if data is stale, surface "Last synced X minutes/hours ago" with a manual refresh.
- OCR capture (sub-feature) requires camera permission + network; prompt clearly when either is missing.
- If the AI Condition Assistant is unavailable, fall back to showing only the deterministic recovery + stack analysis with a note: "AI 설명을 불러올 수 없습니다. 잠시 후 다시 시도해주세요."

## 10. Recent state matters

- Recent state (fatigue / poor sleep / stress / soreness / low appetite) is a peer signal alongside HealthKit data — the recovery analyzer uses it for `subjective_state_alignment`.
- Capturing recent state should be fast: 3–5 tappable options + optional short text, not a form.
- Recent state is daily-scoped; the home tab can prompt once per day.
- Optional but recommended; the analyzer still produces output without it (alignment becomes `neutral`).

## 11. Evidence cards

- Evidence cards always appear with their `evidence_level` (low / moderate / high / consensus_guideline) and review status visible.
- Source references can be hidden behind a "Show evidence" affordance — but the affordance must be present for every card the AI cites.
- Cards with `review_status != reviewed` never render in user-facing UI. Falling back to a generic informational message is preferable.

---

## Screen inventory (first-open scope)

The post-pivot screen inventory:

| Screen | Status | Primary action |
|--------|--------|----------------|
| Splash | Required | Auto-navigate |
| Login / Sign up | Required | Auth |
| Profile setup | Required | Save profile: DOB, gender, exercise type, exercise frequency, pregnancy status, conditions, medications, allergies, preferred reference source (kdca/nih/cns/mhlw) |
| **HealthKit permission** | Required | Request HealthKit scopes; handle granted / partial / denied paths |
| **Home — Today's recovery** | Required | Wearable summary + recent state prompt + stack-related caution badges + "Open today's read" CTA |
| **Recovery detail** | Required | Drill into HRV / RHR / sleep / training-load deltas vs baseline + caution-signal explanations |
| Recent state capture | Required | Quick-tap: fatigue / poor sleep / stress / soreness / low appetite + optional note |
| **AI Condition Assistant panel** | Required | Conservative explanation grounded in Evidence cards + disclaimer + suggested actions |
| **Evidence card detail** | Required | Card claim, evidence_level, source references, recommended responses |
| Stack (current supplements) | Required | View / manage saved supplements; entry points: Manual entry, Scan label |
| Stack item detail | Required | Edit ingredients, daily intake, active/inactive |
| Front scan / product match (sub-feature) | Required | Capture product front → identify or confirm product in catalog |
| Ingredient panel scan (sub-feature) | Required | Capture ingredient / nutrition facts panel for OCR |
| OCR review (sub-feature) | Required | Confirm / correct / retake; Edit + Retake + Pick-from-suggestions always visible |
| History | Required | Past daily reads, scans, AI sessions |
| Profile / settings | Required | Edit profile, manage HealthKit scopes, account |

---

## References

- Implementation checklist: `.claude/skills/expo-ui-polish/SKILL.md`
- Copy risk: `.claude/skills/safety-copy-review/SKILL.md`
- Product intent: `docs/product/product-vision.md`
