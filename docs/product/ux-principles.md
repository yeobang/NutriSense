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

## 1. Mobile-first, photo-first

The fastest path to value is photographing a label. Design every flow with camera capture as the primary entry point.

- The home screen's primary action is "Scan a label" — not a dashboard, not a list.
- The scan flow has **two camera steps**: (1) scan the front of the product to identify it, (2) scan the ingredient panel for OCR extraction. Do not collapse these into one step — they serve different purposes.
- Camera tap → capture → review should feel immediate. Minimize steps between opening the app and scanning.
- Keep OCR review inline; do not push users through multiple navigation levels to correct an ingredient.
- Recent state (fatigue, poor sleep, stress) is captured at the start of the scan flow — a quick 3-second tap before or immediately after product identification, not buried in settings.

## 2. Understand first, optimize second

Before telling users to reduce, keep, or add anything, first make the label understandable.

- The first result screen shows what the product **contains** and what the key ingredients are — in Korean.
- Comparison against the user's stack comes after the label is made legible, not before.
- Don't lead with a score or status badge. Lead with "here is what is in this."

## 3. Actionable output, low cognitive load

Every result screen must answer exactly:
1. What is this?
2. What matters?
3. Does it overlap with what I already take?
4. Should I be cautious?
5. What should I do next?

- One primary call to action per screen.
- Long forms break into steps with visible progress; safe back navigation always available.
- No complex dashboards. The scan → understand → compare → act flow is the product.
- Ingredient lists can be long — virtualize them. Never render unbounded lists.

## 4. OCR is probabilistic — design for recovery, not perfection

- Always surface **Edit**, **Retake photo**, and **Pick from suggestions** on OCR review screens.
- Show a confidence indicator or "Needs review" state. Errors are recoverable, not failures.
- Never auto-accept low-confidence results. Always pause for user confirmation.
- Low-confidence copy example: "일부 성분을 정확히 인식하지 못했습니다. 직접 확인해주세요."
- Do not alarm. Frame as "please review" not "error" or "failed."

## 5. Multilingual label support — UX implications

Users photograph labels in Korean, English, Japanese, and Chinese. The UX must handle this gracefully.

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

- Core flows (viewing saved supplements, reading cached analysis results) should work offline or show a meaningful error.
- OCR capture requires camera permission + network; prompt clearly when either is missing.
- If the AI assistant is unavailable, fall back to showing only the comparison engine results with a note: "AI 설명을 불러올 수 없습니다. 잠시 후 다시 시도해주세요."

## 10. Recent state matters

- The AI assistant uses recent state (fatigue, poor sleep, stress) to provide more relevant guidance.
- Capturing recent state should be fast: 3–5 tappable options + optional short text, not a form.
- Do not require recent state; it is optional context.

---

## Screen inventory (MVP)

The scan flow has **two camera steps**: front-of-product capture for identification, then ingredient panel capture for OCR. Recent state is captured before the first scan.

| Screen | Status | Primary action |
|--------|--------|----------------|
| Splash | Required | Auto-navigate |
| Login / Sign up | Required | Auth |
| Profile setup | Required | Save profile (age, sex, pregnancy status, conditions, medications, allergies) |
| Home | Required | Scan CTA (primary entry point) + recent scan summary + stack count |
| Recent state capture | Required | Quick-tap: fatigue / poor sleep / stress / stomach discomfort + optional note |
| Front scan / product match | Required | Capture product front → identify or confirm product in catalog |
| Ingredient panel scan | Required | Capture ingredient / nutrition facts panel for OCR |
| OCR review | Required | Confirm / correct / retake; Edit + Retake + Pick-from-suggestions always visible |
| Result summary | Required | Standardized label contents + stack overlap + caution flags |
| AI assistant panel | Required | AI explanation + disclaimer + suggested actions |
| Save to stack | Required | Save confirmed product and ingredient entries |
| Stack (current supplements) | Required | View / manage saved products |
| History | Required | Past scans and analyses |
| Profile / settings | Required | Edit profile, account |

---

## References

- Implementation checklist: `.claude/skills/expo-ui-polish/SKILL.md`
- Copy risk: `.claude/skills/safety-copy-review/SKILL.md`
- Product intent: `docs/product/product-vision.md`
