# Evidence Library — Specification

> Created 2026-05-04 as part of the direction pivot. The Evidence Library is the trust layer of the AI Condition Assistant. AI explanations cite evidence cards; AI does not invent claims from raw research.

## Purpose

The Evidence Library is a curated, expert-reviewable store of claims that connect:
- a recovery topic (e.g. "low HRV", "training load increase")
- a supplement, lifestyle factor, or recommended response
- the strength of the supporting evidence

It exists because the AI Condition Assistant must ground every claim in something a pharmacist / clinician would defend. Without it, AI-generated guidance becomes a liability — a paper title is not a recommendation.

## What an evidence card is

```json
{
  "id": "<uuid>",
  "topic": "low_hrv",
  "related_metrics": ["hrv_sdnn_ms"],
  "trigger_condition": {
    "metric": "hrv_sdnn_ms",
    "operator": "below_baseline_p25",
    "delta_threshold": -15
  },
  "claim": "Reduced HRV often coincides with insufficient recovery; reviewing sleep, hydration, and training load is appropriate before considering supplement changes.",
  "recommended_response": [
    "review_sleep",
    "review_hydration",
    "review_training_intensity",
    "consider_professional_review_if_persistent"
  ],
  "supplement_note": "Some evidence discusses magnesium in relation to sleep or muscle function, but individual response varies and routine supplementation is not a default recommendation.",
  "evidence_level": "moderate",
  "source_type": "guideline_summary",
  "source_references": [
    {"label": "ACSM training load guideline 2023 (summary)", "url": "https://...", "accessed_at": "2026-04-30"},
    {"label": "Plews & Laursen, HRV-guided training overview", "url": "https://...", "accessed_at": "2026-04-30"}
  ],
  "reviewed_by": "<uuid of pharmacist / SME / null until reviewed>",
  "review_status": "draft",
  "last_reviewed_at": null,
  "version": 1,
  "deprecation_replaces": null,
  "deprecation_reason": null,
  "created_at": "2026-05-04T...",
  "updated_at": "2026-05-04T..."
}
```

## Field rules

| Field | Rule |
|---|---|
| `topic` | Lowercase snake_case. From the topic taxonomy below. |
| `related_metrics[]` | Wearable signal codes (see `wearable-recovery-spec.md`) and/or supplement canonical IDs. |
| `trigger_condition` | Optional. When set, retrieval can match it against the user's recovery analyzer output. Soft contract — match is advisory, not hard. |
| `claim` | One sentence, conservative, uncertainty-aware. No absolute or causal language ("X causes Y", "X improves Y"). |
| `recommended_response[]` | From the response taxonomy below. Codes only — copy is rendered by the safety-copy layer. |
| `supplement_note` | Optional. Soft framing ("some evidence discusses…", "individual response varies"). Never prescriptive. |
| `evidence_level` | One of `low` \| `moderate` \| `high` \| `consensus_guideline`. Default `low`. |
| `source_type` | One of `peer_reviewed_paper` \| `meta_analysis` \| `clinical_guideline` \| `regulatory_authority` \| `expert_summary` \| `internal_curation`. |
| `review_status` | One of `draft` \| `needs_review` \| `reviewed` \| `rejected` \| `deprecated`. |
| `version` | Integer. Bumped on substantive content change; previous version preserved for audit. |

## Topic taxonomy (first-open seed)

Cards expected in the first-open seed (drafts at minimum, ideally `reviewed` for the highest-frequency ones):

**Recovery / wearable topics**
- `elevated_resting_hr`
- `low_hrv`
- `insufficient_sleep`
- `training_load_increase`
- `caffeine_and_sleep`
- `alcohol_and_recovery`
- `hydration_and_electrolytes`

**Supplement / nutrient topics (recovery context)**
- `iron_and_endurance`
- `vitamin_d_and_recovery`
- `magnesium_and_sleep`
- `magnesium_and_muscle_function`
- `creatine_and_strength_recovery`
- `omega_3_and_recovery`
- `protein_intake_and_recovery`

**Stack-pattern topics**
- `multivitamin_overlap_with_single_mineral_supplements`
- `vitamin_k2_and_anticoagulant_caution`
- `iron_and_calcium_absorption_competition`
- `pregnancy_supplement_caution_overview`

**Active-user pattern topics (backlog — 2026-05-11)**

Cards specifically calibrated for users with regular training volume. These exist because Apple Health's default tone ("rest more") is wrong for an active user whose HRV dip simply tracks normal weekly load. Each card pairs a deterministic analyzer pattern (caution_signals + workouts_summary + training_load_7d) with conservative, evidence-grounded supplement / lifestyle context.

- `training_overload_magnesium` — repeated `HRV_DECREASED` + `TRAINING_LOAD_HIGH` over multiple days
- `endurance_iron_low_hrv` — sustained low HRV in endurance athletes (running / cycling); discusses iron status in context, never recommends supplementation outright
- `elevated_rhr_dehydration_electrolytes` — `RHR_ELEVATED` paired with high training volume; hydration + electrolyte review
- `poor_sleep_protein_timing_active_users` — `SLEEP_DEFICIT` in users with high active_energy_kcal; discusses protein timing literature
- `consecutive_hard_days_glycogen_recovery` — 2+ days of high-intensity workouts; carbohydrate / recovery-window evidence
- `respiration_elevated_training_recovery` — elevated respiration rate during recovery windows in trained users
- `normal_training_load_calibration` — informational card: "your training load is within YOUR own range; this signal is not abnormal for an active user" — counters the Apple Health rest-more default
- `subjective_fatigue_vs_objective_signals_mismatch` — recent_state_log says "fatigue" but objective signals are within baseline (or vice-versa); discusses alignment

These cards are draft until pharmacist / clinical-nutritionist review. They must NOT recommend a specific supplement to start or stop — only frame the evidence and suggest review.

This list is illustrative, not exhaustive. New topics enter via the review workflow.

## Pattern → card retrieval mapping

The recovery analyzer emits `caution_signals[]` and `suggested_focus_areas[]` per day. The Evidence Agent maps these to candidate card topics. Mapping is *advisory* — the Evidence Agent may retrieve cards not directly triggered if profile / stack context warrants.

| Analyzer signal | Candidate active-topic cards |
|---|---|
| `HRV_DECREASED` (sustained, active user) | `low_hrv`, `training_overload_magnesium`, `normal_training_load_calibration` |
| `RHR_ELEVATED` + high active_energy | `elevated_resting_hr`, `elevated_rhr_dehydration_electrolytes` |
| `SLEEP_DEFICIT` + workout day | `insufficient_sleep`, `poor_sleep_protein_timing_active_users` |
| `TRAINING_LOAD_HIGH` (7d) + low HRV | `training_load_increase`, `training_overload_magnesium`, `consecutive_hard_days_glycogen_recovery` |
| `subjective_state_alignment = misaligned` | `subjective_fatigue_vs_objective_signals_mismatch` |
| Active-user with normal-range signals | `normal_training_load_calibration` (counter-anchor against rest-more default) |

The mapping is a soft contract: the Evidence Agent uses these as ranking hints, not hard filters. Cards still must be `review_status = reviewed` to reach user-facing output.

## Recommended response taxonomy

Returned in `recommended_response[]`. Frontend / safety-copy layer maps each to localized copy.

| Code | Meaning |
|---|---|
| `review_sleep` | Suggest reviewing sleep duration, timing, consistency |
| `review_hydration` | Suggest reviewing fluid + electrolyte intake |
| `review_caffeine` | Suggest reviewing caffeine timing and dose |
| `review_alcohol` | Suggest reviewing alcohol intake |
| `review_training_intensity` | Suggest considering a lower-intensity day |
| `review_training_volume` | Suggest considering reduced training volume |
| `review_stack_for_overlap` | Suggest reviewing supplement stack for ingredient overlap |
| `review_stack_for_excess` | Suggest reviewing stack for ingredients above the upper limit |
| `review_with_pharmacist` | Suggest reviewing with a pharmacist |
| `review_with_physician` | Suggest reviewing with a physician |
| `consider_professional_review_if_persistent` | If the pattern continues over time, suggest professional review |
| `informational_only` | No recommended user action; this card adds context, not direction |

## Retrieval contract

The Evidence Agent receives a context bundle from the AI Condition Assistant pipeline:

```json
{
  "active_topics": ["low_hrv", "training_load_increase"],
  "active_supplements_canonical_ids": ["00000001-0000-0000-0000-000000000004", ...],
  "user_constraints": {"medications": ["amiodarone"], "pregnancy": false}
}
```

It returns a ranked list of evidence cards with:
- `review_status = reviewed` for any card that becomes user-facing
- `evidence_level` exposed alongside the card so the AI / UI can show "moderate evidence" / "expert summary"
- the trigger_condition match flag so the AI can prefer cards whose trigger matches the user's actual state

Rules:
- Cards with `review_status != reviewed` MUST NOT enter user-facing AI output. They CAN be used internally for review queue prioritization.
- A card with `evidence_level = low` may still be retrieved; the AI must phrase it more conservatively.
- If `user_constraints.medications` matches a caution-keyword on a card, the caution flag is raised regardless of topic.

## Authoring workflow

1. **Draft** — author (engineer / SME) creates a card with `review_status = draft`. Source references attached.
2. **Submit for review** — author flips to `needs_review`. Card appears in the pharmacist / expert queue.
3. **Review** — reviewer rejects (with reason) → `rejected` and card is hidden, OR approves → `reviewed`, `reviewed_by` filled, `last_reviewed_at` set.
4. **Use** — reviewed cards become eligible for retrieval.
5. **Re-review** — cards with `last_reviewed_at` older than 12 months are flagged for re-review automatically.
6. **Deprecate** — when superseded by a new card, set `review_status = deprecated`, `deprecation_replaces` to the new card's id, `deprecation_reason` filled.

## Anti-patterns (must not happen)

- A card whose `claim` says "supplement X improves metric Y". Always frame as discussion, association, or context.
- A card with no `source_references` and `evidence_level >= moderate`.
- Bypassing the review queue to push `review_status = reviewed` directly.
- Citing the latest paper at user-facing surface without a card.
- Mixing two unrelated topics in one card. One card, one topic.
- Using `review_status = reviewed` for translated copy variations without re-reviewing the translation.

## Storage

`evidence_cards` table in Supabase. Service-role write only. RLS allows all authenticated users to read cards with `review_status = reviewed`. Internal review tooling uses a dedicated admin route (not yet specced; deferred to post-first-open).

## Versioning

`evidence_cards.version` increments on substantive change. Previous versions are preserved as a separate row with the same `id` only if reverting; otherwise content history lives in the audit log. AI assistant requests record the `(card_id, card_version)` pair so historical responses can be replayed against the exact card content used at the time.

## Exercise physiology evidence stream (P1 — runner persona)

> Added 2026-05-19. The supplement/pharmacist stream covers nutrition and safety claims. The exercise physiology stream covers sports science claims: training adaptation, fitness metrics, periodization, and overtraining. These require a different reviewer (exercise physiologist / sports scientist), not a pharmacist.

### Why a separate stream

Pharmacist review gates supplement safety: dosing, interactions, medical caution. Exercise physiology claims gate differently: they describe training adaptation patterns and what wearable metrics mean for a runner. The evidence level standards are comparable, but the reviewer competency is different.

The two streams converge in the AI Condition Assistant, which uses both to ground its response.

### Exercise physiology review gate

| Role | Responsibility |
|---|---|
| Exercise physiologist / sports scientist | Review cards in this stream. Not a pharmacist. SME is an accredited sports scientist (ACSM, NSCA, or equivalent) or published exercise physiology researcher. |
| Pharmacist | Reviews supplement safety and clinical caution cards only. Does not review exercise physiology cards. |

Cards in this stream use `source_type` values: `peer_reviewed_paper` | `meta_analysis` | `clinical_guideline` | `expert_summary` | `regulatory_authority`. The evidence_level scale is the same.

### Exercise physiology topic taxonomy (P1 backlog)

These topics map to the P1 advanced metrics defined in `wearable-recovery-spec.md`. Cards do not prescribe training changes — they contextualize what the metrics mean and what the research says about adaptation patterns.

**VO2max and aerobic capacity**
- `vo2max_training_block_adaptation` — how different training phases (base, build, intensity, taper) contribute to VO2max changes; block periodization evidence
- `vo2max_plateau_interpretation` — what a 4+ week plateau means and what the literature suggests contributes
- `interval_training_vo2max` — high-intensity interval training and VO2max gains; evidence for Z4/Z5 dose

**Running economy (Pa:Hr)**
- `pa_hr_running_economy_marker` — Pa:Hr as a proxy for running economy; literature on aerobic efficiency change over training
- `running_economy_training_adaptation` — what improves running economy: plyometrics, strength training, Z2 volume

**Heart rate recovery**
- `hr_recovery_fitness_marker` — HRR (1-min post-exercise) as a VO2max proxy and training response marker; normative ranges and improvement rates
- `hr_recovery_overtraining_signal` — stalled or worsening HRR as an early overtraining signal; multi-week pattern evidence

**Cardiac drift and aerobic base**
- `cardiac_drift_aerobic_efficiency` — what cardiac drift (HR rise at sustained pace) means; how base training reduces drift
- `cardiac_drift_long_run_context` — interpretation of drift in endurance athletes; what delta is concerning vs expected

**Lactate threshold**
- `lactate_threshold_hr_training` — LT HR as an endurance capacity marker; how training shifts the threshold; correlation to race pace
- `lactate_threshold_estimation_methods` — how to estimate LT without lab testing; validity of field methods

**Overtraining and recovery**
- `overtraining_syndrome_multi_signal` — multi-metric overtraining detection; early warning patterns (HRV + RHR + HRR + Pa:Hr combined); evidence for early intervention
- `training_periodization_recovery_blocks` — evidence for taper/recovery block effectiveness; how long to restore baseline signals
- `consecutive_hard_days_limit` — accumulated fatigue over 2+ hard days; research on diminishing returns and recovery priority

**Active-user calibration (intersection with existing stream)**
- `normal_training_load_hrv_dip` — HRV dip after a hard training day is expected, not pathological; calibration for active users (overlaps with `normal_training_load_calibration` in the supplement stream)
- `active_user_rhr_baseline` — active users' RHR baseline is lower than population; elevated RHR in context of hard training vs illness

### Pattern → exercise physiology card mapping

| Analyzer signal (P1 codes) | Candidate exercise physiology cards |
|---|---|
| `OVERTRAINING_RISK` | `overtraining_syndrome_multi_signal`, `consecutive_hard_days_limit`, `training_periodization_recovery_blocks` |
| `PA_HR_STALLED` or `PA_HR_DEGRADING` | `pa_hr_running_economy_marker`, `running_economy_training_adaptation`, `overtraining_syndrome_multi_signal` |
| `HRR_DECREASED` | `hr_recovery_overtraining_signal`, `hr_recovery_fitness_marker` |
| `VO2MAX_PLATEAU` | `vo2max_plateau_interpretation`, `interval_training_vo2max` |
| `CARDIAC_DRIFT_HIGH` | `cardiac_drift_aerobic_efficiency`, `cardiac_drift_long_run_context` |
| `LT_HR_STALLED` | `lactate_threshold_hr_training`, `lactate_threshold_estimation_methods` |
| `TRAINING_BLOCK_EFFECTIVE` | `vo2max_training_block_adaptation` (positive context card) |
| `HRV_DECREASED` (active user, within training block) | `normal_training_load_hrv_dip`, `active_user_rhr_baseline` |

### Paper sources to target (for card authoring)

These are the primary literature targets for the exercise physiology stream. Cards are authored from these sources after sports scientist review — not auto-ingested.

- ACSM Position Stands (VO2max, training load, overtraining)
- Plews & Laursen — HRV-guided training series
- Billat — Lactate threshold and interval training research
- Seiler — Polarized training and aerobic base evidence
- Noakes — Central governor / overtraining syndrome
- Buchheit — HRR as VO2max proxy; autonomic recovery markers
- Paavolainen — Running economy and neuromuscular training
- Mujika & Padilla — Tapering and performance

Cards are not authored until a sports scientist reviews the source and approves the claim framing.

## Open questions

- [ ] How are pharmacist / SME identities stored? `reviewed_by` is a UUID — pointing at what table?
- [ ] Exercise physiologist identity storage — same `reviewers` table with a `role` column distinguishing pharmacist vs sports scientist?
- [ ] Multi-language card content: one card with localized fields vs separate cards per language?
- [ ] Auto-deprecation when a regulator updates a guideline (e.g. KDCA bumps an UL).
- [ ] Exposing card sources to the user vs hiding them behind a "view evidence" affordance.
- [ ] Exercise physiology cards: should they ever be surfaced without pharmacist review? (They involve no clinical safety claims — sports scientist review may suffice.)
