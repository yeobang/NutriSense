---
name: ocr-normalization
description: Normalize OCR text, units, and fuzzy matching for supplement labels in Korean, English, Japanese, and Chinese, with testable pipelines and safe fallbacks.
---

# OCR normalization (Gemini)

Use this skill when changing the OCR sub-pipeline (Stages S1–S3 of the supplement-stack stream). After the 2026-05-04 pivot, OCR is a **sub-feature** — it remains the supplement-stack input path but is no longer the product identity.

**Canonical body**: [`.claude/skills/ocr-normalization/SKILL.md`](../../../.claude/skills/ocr-normalization/SKILL.md). Read that file for unit-conversion rules, alias-matching thresholds, and test fixture patterns.

## Trigger
- Changes to `app/services/gemini_extractor.py`, `app/services/normalization.py`, or `app/services/ocr_service.py`
- A new alias batch enters `ingredient_aliases`
- Matcher fuzzy-threshold change (currently 0.88 since 2026-05-02)
- New unit added to the conversion table

## Always
- Per-day rollup of LLM cost — Gemini 2.5 Flash free tier on this project's key is ~20 RPD
- Multilingual alias coverage for KR / EN / JP / CN where possible
- Confidence threshold changes need a regression test against a real-label corpus
