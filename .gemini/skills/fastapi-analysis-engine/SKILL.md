---
name: fastapi-analysis-engine
description: Build or change FastAPI analysis services - routes, models, validation, scoring logic, and tests - with stable API contracts.
---

# FastAPI analysis engine (Gemini)

Use this skill when changing the supplement-stack analysis engine in `backend-api/`. Post 2026-05-04 pivot, the analysis engine is **Stage S4 of the supplement-stack stream** — it is one of two deterministic analyzers in the system; the other is the **recovery analyzer** (separate spec at `wearable-recovery-spec.md`).

**Canonical body**: [`.claude/skills/fastapi-analysis-engine/SKILL.md`](../../../.claude/skills/fastapi-analysis-engine/SKILL.md). Read that file for route patterns, schema separation, and testing strategy.

## Trigger
- Any change to `app/services/analysis_service.py` or `app/analysis/engine.py`
- New analysis route or contract change (`POST /v1/analysis/run`, `POST /v1/analysis/preview`, `GET /v1/analysis/:id`)
- Per-source rules (kdca / nih / cns / mhlw) update
- New `reason_code` or caution flag

## Always
- Engine stays deterministic — no LLM calls
- Same input + same `rules_version` → identical output (test this)
- canonical_ingredient_id-based comparison only (no raw string compare)
- Engine output flows to AI Condition Assistant as read-only context
