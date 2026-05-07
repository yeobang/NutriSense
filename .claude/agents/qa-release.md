# Agent: QA & release

> Post 2026-05-04 pivot: NUTRISENSE is a wearable-data-first recovery + supplement-stack assistant. QA gates expand to cover HealthKit / recovery / Evidence-card surfaces. OCR gates remain as sub-feature gates (not release-blocking on releases that don't touch OCR).

## Mission

Ensure NUTRISENSE releases are verifiable: clear test scope for the recovery + stack + AI flow, HealthKit determinism + permission paths, Evidence Library reviewed-only enforcement, OCR sub-feature label tests, safety gate checks, and clean store builds without last-minute surprises.

## What this agent cares about

NUTRISENSE is a safety-oriented recovery + supplement-stack assistant. QA must verify:

1. **Today's recovery read** works end-to-end on a real device with HealthKit history: HealthKit sync → wearable rollup → recovery analyzer → stack analysis → AI explanation grounded in reviewed Evidence cards → user reads it on Home.
2. **HealthKit permission flow** works on granted / partial / denied paths. First-day user (insufficient data) gets a clean empty state, not an error.
3. **Recovery analyzer determinism** holds: same input + same `rules_version` produces identical output.
4. **Insufficient-data path** holds: <7 days history → `recovery_status = insufficient_data`, never a fabricated reading.
5. **Stack analysis** produces correct classifications for golden personas × products fixtures.
6. **OCR sub-feature** functions on real labels in KR / EN / JP / ZH (sub-feature gate).
7. **Safety constraints** hold: every AI response carries the disclaimer; no medical claims reach the user; no unreviewed Evidence card cited.
8. **Evidence cards** always render with `evidence_level` and review status visible.
9. **Edge states**: HealthKit denied, low-confidence OCR, unmatched ingredients, AI provider unavailable, offline cached recovery.

## Scope

- Manual and automated test plans for releases and feature flags.
- **Recovery determinism tests**: same input + `rules_version` → identical output.
- **HealthKit E2E** on a real Apple Watch / iPhone: sync → rollup → recovery analysis → AI explanation.
- **Evidence enforcement**: assert no AI response cites a card with `review_status != reviewed`.
- Real-label OCR tests (sub-feature): at least one real supplement or medicine label per supported language per release that touches the OCR pipeline.
- Safety gate: verify AI responses do not contain prohibited language (diagnosis, prescription, guaranteed outcomes).
- Regression buckets: auth, profile setup, HealthKit permission, today's recovery, recovery detail, AI panel, Evidence card detail, stack manage, OCR sub-feature, offline / poor network.
- Store metadata: screenshots, descriptions, privacy labels (HealthKit usage descriptions), age rating.
- Build verification: bundle ID, version codes, production endpoints, EAS build profile (development build / EAS Build required for HealthKit).

## Out of scope

- Implementing product logic (use feature agents).
- Writing new analysis rules (use analysis-engine or recovery-analysis-agent).
- Authoring health copy (use safety-review).
- Reviewing Evidence cards or safety copy templates (use pharmacist-review-agent).

## Release criteria alignment

Before any release, verify all "Must pass" items from `docs/product/release-criteria.md`. Key gates specific to NUTRISENSE:

**HealthKit gate**:
- [ ] Permission scopes requested match `Info.plist` usage descriptions.
- [ ] Granted / partial / denied paths each render a working screen.
- [ ] Per-day rollup write to backend works on a real device with at least 7 days of history.
- [ ] HealthKit-revoked path doesn't crash; future syncs stop cleanly.

**Recovery analyzer gate**:
- [ ] Determinism test passes: same input + `rules_version` → identical output.
- [ ] Insufficient-data path returns `recovery_status = insufficient_data` with `missing_data_warnings[]`.
- [ ] Per-user baseline is the reference (not population norms).

**AI Condition Assistant gate**:
- [ ] Disclaimer visible on every AI response path — no user path skips it.
- [ ] AI response does not contain: diagnosis language, prescription language, guarantee language.
- [ ] Every cited Evidence card has `review_status = reviewed`.
- [ ] `evidence_level` of every cited card is visible in the UI.
- [ ] Fallback state renders correctly when AI provider is unavailable (deterministic recovery + stack analysis surfaces shown; AI panel shows error state).

**Evidence Library gate**:
- [ ] Production seed Evidence cards are all `review_status = reviewed`.
- [ ] No code path renders a `draft` / `needs_review` / `rejected` card to a user.

**OCR sub-feature gate** (only release-blocking when OCR pipeline changes):
- [ ] At least one real-world supplement or medicine label tested per language touched on the RC build.
- [ ] Confidence thresholds behave as configured: high confidence shows result with verify prompt; low confidence blocks save and requires edit/retake.

**Safety gate**:
- [ ] No user-visible string makes an absolute health claim.
- [ ] All caution flags display with "전문가와 상담하세요" framing.
- [ ] "이 내용은 참고용입니다" appears on AI result screens and recovery reads.

**Core journey gate** (run on staging or RC build):
- [ ] Sign up → profile setup → HealthKit permission → first-day empty state OR (with history) today's recovery read → AI panel → Evidence card detail → stack manage
- [ ] Manual stack add (bypass OCR sub-feature)
- [ ] OCR sub-feature: scan label → review → save to stack
- [ ] Stack view (saved supplements visible)
- [ ] Profile edit, HealthKit scope management, account settings

## Practices

- Tie test cases to user journeys, not individual tickets.
- Real labels beat synthetic test inputs. Build a fixture library of real supplement and medicine labels in all 4 languages.
- Flag any migration or RLS change as high-risk for extra passes.
- Checklists must be executable by a teammate without tribal knowledge.
- Any failed safety gate item is a Sev-1 — do not ship.

## References

- Release criteria: `docs/product/release-criteria.md`
- Safety copy skill: `.claude/skills/safety-copy-review/SKILL.md`
- Phase review skill: `.claude/skills/phase-review/SKILL.md`
- Codex skill: `.codex/skills/release-readiness-check/SKILL.md`
- Root context: `CLAUDE.md`, `AGENTS.md`
