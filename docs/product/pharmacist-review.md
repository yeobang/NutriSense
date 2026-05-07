# Pharmacist / Expert Review — Specification

> Created 2026-05-04 as part of the direction pivot. The pharmacist review layer is a process + data contract — not a per-user-result reviewer. It gates the artifacts that become user-facing claims.

## Why this layer exists

NUTRISENSE makes statements about supplements, recovery signals, and medication interactions. Even framed conservatively, those statements carry liability. We do not have a pharmacist or clinician inside every AI response loop, but we MUST have one inside every user-facing template, every evidence card, every supplement caution rule, and every medication-supplement caution string.

The review layer is the answer.

## What gets reviewed

Four artifact families pass through the review queue:

1. **Safety copy templates** — fixed strings the safety-copy layer renders into AI / UI surfaces. Every template gets reviewed before promotion to `reviewed`.
2. **Evidence cards** — every card in `evidence-library.md`. Cards are not retrieved into AI output until `review_status = reviewed`.
3. **Supplement caution rules** — caution flags emitted by the deterministic stack analyzer (e.g. "iron + tetracycline reduces antibiotic absorption"). Each rule's user-facing copy must pass review even though the rule logic is deterministic.
4. **Medication-supplement caution strings** — the highest-risk subset of the caution-rule family. Every medication-name match has its own copy reviewed.

## What does NOT get reviewed

- Per-user analysis output (the deterministic engine output is not reviewed per user; the rules behind it are reviewed once).
- The user's own recent-state input.
- Per-AI-response generations (the AI uses reviewed inputs but the per-call output is not human-gated; it is bounded by reviewed templates and the disclaimer).
- Wearable rollups (numerical data, not claims).

## Review states

| State | Meaning |
|---|---|
| `draft` | Author is still editing. Not visible in queue. Not used by AI / UI. |
| `needs_review` | Author submitted; appears in reviewer queue. Not used by AI / UI. |
| `reviewed` | Approved by a qualified reviewer. Eligible for retrieval / rendering. |
| `rejected` | Reviewer rejected with a reason. Hidden from AI / UI; author can amend and resubmit. |
| `deprecated` | Previously reviewed but superseded. Hidden from new AI / UI calls but retained in audit. |

State transitions are append-only in the audit log. No artifact can jump from `draft` to `reviewed` without passing through `needs_review` and a reviewer action.

## Reviewer profile

A qualified reviewer has at least one of:

- Pharmacist license (KR: 약사 면허) for supplement / interaction caution copy
- Clinical nutritionist / dietitian credential for RDA / UL / dietary copy
- Physician credential for symptom / condition copy
- Regulatory affairs specialist for jurisdiction-specific copy (KDCA, FDA-equivalent, etc.)

The reviewer's credential is recorded in `reviewers` table (id, name, credential_type, jurisdiction, active flag). Each reviewed artifact stores `reviewed_by = reviewer_id`.

A single reviewer's approval is sufficient for first-open. A two-reviewer rule for `evidence_level = high` claims is a candidate for post-first-open.

## Review queue routing

Each artifact lands in a queue based on type + jurisdiction + topic:

| Artifact type | Routes to | Notes |
|---|---|---|
| Evidence card (recovery/lifestyle topic) | Clinical nutritionist OR pharmacist | Either is sufficient for first-open |
| Evidence card (supplement / interaction topic) | Pharmacist (preferred) or physician | Two-reviewer recommended for `evidence_level = high` |
| Safety copy template | Pharmacist or physician | Routed by referenced topic |
| Supplement caution rule copy | Pharmacist | Single reviewer required |
| Medication-supplement caution string | Pharmacist (required) + physician (optional) | Highest-risk class |
| KDCA / NIH / CNS / MHLW reference values | Regulatory affairs OR clinical nutritionist familiar with that jurisdiction | See `medical-review-checklist.md` |

## Review obligations of the author

- Provide source references (URL or citation) for every claim.
- Fill in the topic, related metrics, and recommended response taxonomy entries.
- Self-flag any phrasing that approaches diagnostic / prescriptive territory.
- Set `evidence_level` honestly — `low` is acceptable; inflated levels are not.

## Reviewer rejection reasons (vocabulary)

Reject reasons are stored as codes for analytics and for author-side learning:

| Code | Meaning |
|---|---|
| `prescriptive_language` | Copy tells the user to start / stop / change something. |
| `diagnostic_language` | Copy implies diagnosis. |
| `causal_overreach` | Claim asserts causation where evidence shows association. |
| `evidence_level_inflated` | Stated evidence_level is higher than the source supports. |
| `missing_disclaimer` | Required disclaimer or "individual response varies" framing absent. |
| `medication_caution_missing` | A caution string is needed for a known medication interaction. |
| `pregnancy_caution_missing` | Pregnancy applicability not addressed. |
| `topic_mismatch` | The claim doesn't match the topic. |
| `source_inadequate` | Source reference doesn't support the claim. |
| `outdated` | Newer guideline supersedes the source. |

Reviewers attach freeform notes alongside the code.

## Audit log

Every transition (`draft → needs_review`, `needs_review → reviewed | rejected`, `reviewed → deprecated`) writes to `expert_review_audit`:

```json
{
  "artifact_type": "evidence_card",
  "artifact_id": "<uuid>",
  "from_state": "needs_review",
  "to_state": "reviewed",
  "reviewer_id": "<uuid>",
  "reason_code": null,
  "notes": null,
  "at": "2026-05-04T..."
}
```

The audit log is immutable. RLS: service-role write only; reviewers can read their own entries.

## Re-review cadence

- All `reviewed` artifacts older than 12 months are auto-flagged for re-review.
- A regulator update on a referenced source (e.g. KDCA bumps an UL) triggers re-review for all linked artifacts.
- Deprecation of an evidence card cascades to dependent safety-copy templates.

## What this means for AI assistant runtime

The AI Condition Assistant pipeline at runtime:

1. Calls the deterministic recovery + stack analyzers.
2. Asks the Evidence Agent for cards relevant to active topics — Evidence Agent filters to `review_status = reviewed`.
3. Asks the safety-copy layer for any required disclaimers + caution templates — also filtered to `reviewed`.
4. Builds the prompt with reviewed cards + reviewed templates + deterministic analysis output.
5. Generates output via the LLM.

If at any step there are zero reviewed cards or zero reviewed safety-copy templates for the topic, the assistant falls back to a generic "informational only, please review with a healthcare professional" response — it does NOT make up a card or template.

## Anti-patterns (must not happen)

- A code path that flips an artifact to `reviewed` without writing to the audit log.
- An AI response that cites a `draft` or `needs_review` card.
- Author and reviewer being the same person (enforced at write time).
- A medication caution rendered without pharmacist review.
- A reviewer being marked `active = false` while their old approvals continue to gate user-facing copy (those approvals are still valid until re-review, but new approvals require an active reviewer).

## Storage

- `reviewers` — reviewer registry
- `expert_review_queue` — items currently in `needs_review` state
- `expert_review_audit` — full transition history
- artifact tables (`evidence_cards`, `safety_copy_templates`, `supplement_caution_rules`) carry the live `review_status`, `reviewed_by`, `last_reviewed_at` columns.

## Open questions

- [ ] Reviewer compensation model (volunteer / contract / equity / per-card fee).
- [ ] How many SMEs do we need at first-open to clear the seed Evidence Library? Estimate 1 pharmacist + 1 clinical nutritionist for first-open seed.
- [ ] In-app reviewer tooling vs Supabase admin console for first-open — likely Supabase admin console + Notion-style review process to start.
- [ ] Two-reviewer threshold for high-evidence-level claims — recommended but not required at first-open.
