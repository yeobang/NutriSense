---
name: safety-copy-review
description: Review and tighten user-facing health-related copy so it avoids medical claims and aligns with safe, clear language.
---

# Safety copy review

Use this skill when adding or editing any string shown to users that describes supplements, nutrients, dosing, health outcomes, or analysis results. Required before shipping changes to health copy.

## Red flags — flag these immediately

- Diagnostic language: "치료", "진단", "처방", "cure," "treat," "diagnose"
- Absolute outcome promises: "~할 것입니다", "guaranteed," "will always," "clinically proven" without substantiation and legal sign-off
- Replacing professional care: implies the app replaces a clinician, pharmacist, or lab
- Fear-inducing phrasing about a supplement combination without a clear "consult a professional" follow-up

## Preferred patterns

- Informational framing: "~할 수 있습니다" (may), "often," "based on your logged intake"
- Professional consultation nudge: "전문가와 상담하는 것을 권장합니다"
- Separate **information** from **advice**: show data and context; avoid imperative medical instructions
- Reference framing: "이 분석은 참고용입니다. 건강 관련 결정은 전문가와 상담하세요."

## NUTRISENSE-specific framing

Analysis output (reduce / keep / consider adding) must be framed as an **informational summary based on logged intake**, not a medical recommendation.

- Safe: "현재 기록된 섭취량을 기준으로 비타민 D가 권장 섭취량을 초과할 수 있습니다."
- Unsafe: "비타민 D가 과다 복용 중입니다. 즉시 줄이세요."
- Safe: "These nutrients may overlap based on your current log. Consider reviewing with a healthcare professional."
- Unsafe: "You are over-supplementing. Stop taking Vitamin D immediately."

## Process

1. List every new or changed user-visible string in the PR or task.
2. Classify each: **informational**, **behavioral nudge**, or **risk-sensitive**.
3. Soften or qualify risk-sensitive lines; add disclaimers where the product requires them.
4. Flag uncertain strings rather than guessing at compliance.

## Done when

Copy is honest, non-alarming, and unlikely to be read as regulated medical advice. Any remaining risk-sensitive strings have explicit product/legal sign-off documented in the PR.
