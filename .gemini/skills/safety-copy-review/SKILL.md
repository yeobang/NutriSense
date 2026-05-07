---
name: safety-copy-review
description: Review and tighten user-facing health-related copy so it avoids medical claims and aligns with safe, clear language.
---

# Safety copy review (Gemini)

Use this skill when adding or editing any user-visible string about supplements, recovery signals, dosing, AI explanations, or caution flags.

**Canonical body**: [`.claude/skills/safety-copy-review/SKILL.md`](../../../.claude/skills/safety-copy-review/SKILL.md). Read that file for the full rules; this stub is the index entry for Gemini CLI.

## Trigger
- Any new or changed string in mobile UI that references health, supplements, recovery, sleep, HRV, RHR, training load, or medication
- Any change to AI Condition Assistant prompt template
- Any change to evidence card recommended_response → user-facing copy mapping
- Any change to caution flag rendering

## Always
- "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요." disclaimer present on every AI surface
- No "치료", "진단", "보장", "임상 검증" type absolute language
- "~할 수 있습니다" / "검토하시는 것이 좋습니다" framing over prescriptive
