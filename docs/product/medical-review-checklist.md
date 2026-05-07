# Medical review checklist

This document lists every artifact in the NUTRISENSE product that needs sign-off from a qualified clinical or regulatory reviewer before the product can be promoted from `provisional_bootstrap` to `stable` and shipped to end users.

The reviewer does **not** need to read code. Each item below points to a file or string a non-engineer can read and approve, reject with a reason, or amend.

---

## Reviewer profile

A suitable reviewer is one of:

- A registered dietitian or clinical nutritionist with familiarity in DRI/RDA frameworks across the four target jurisdictions (Korea / US / China / Japan).
- A pharmacist with experience in supplement-medication interactions.
- A physician (preferred for caution and contraindication review).
- A regulatory affairs specialist for the supplement category in the relevant market.

For Korean-market launch, KDCA (Korea Disease Control and Prevention Agency) and 식약처 (MFDS) familiarity is preferred for the `kdca` rules file.

---

## Sign-off gates

Each table at the bottom of every section has a **Sign-off** column. The product cannot be promoted to `stable` until every row in every section is signed.

Reviewers should record sign-off in `docs/product/portfolio-log.md` with their name, date, and a one-line summary of any conditions.

---

## 1. Reference Intake & Upper Limit values

**File**: `backend-api/app/analysis/rules/1.0.0-{kdca,nih,cns,mhlw}.json`

Each file currently contains 20 nutrients. For each nutrient, the reviewer checks:

- `display_name` matches the official name used by the regulator
- `unit` matches the regulator's published unit (mcg / mg / IU / g)
- `reference_intake.value` (the default adult value) matches the regulator's RDA/RDI/AI
- `reference_intake.per_life_stage` covers child / teen / adult / senior / pregnant / lactating with regulator-published values
- `reference_intake.per_demographic` (sex × life_stage splits, e.g. `adult:male`, `adult:female`) — when a regulator publishes sex-specific values, they must appear here
- `upper_limit.value` matches the regulator's UL (Tolerable Upper Intake Level). `null` is allowed only when the regulator has not established a UL.
- `upper_limit.per_life_stage` covers life-stage-specific ULs — child UL is almost always lower than adult UL; pregnancy UL frequently differs.

### Nutrients in scope (4 source files × 20 nutrients = 80 reference sets)

| # | canonical_key | display_name | scope | Sign-off (kdca / nih / cns / mhlw) |
|---|---|---|---|---|
| 1 | `vitamin_a` | Vitamin A | RI + UL + life-stage | ☐ ☐ ☐ ☐ |
| 2 | `vitamin_b1` | Vitamin B1 | RI + UL | ☐ ☐ ☐ ☐ |
| 3 | `vitamin_b2` | Vitamin B2 | RI + UL | ☐ ☐ ☐ ☐ |
| 4 | `vitamin_b3` | Vitamin B3 (Niacin) | RI + UL — verify NE vs niacin form | ☐ ☐ ☐ ☐ |
| 5 | `vitamin_b6` | Vitamin B6 | RI + UL | ☐ ☐ ☐ ☐ |
| 6 | `vitamin_b12` | Vitamin B12 | RI + UL | ☐ ☐ ☐ ☐ |
| 7 | `folate` | Folate | RI + UL — verify DFE conversion + pregnancy UL | ☐ ☐ ☐ ☐ |
| 8 | `biotin` | Biotin | RI (no UL set in many sources) | ☐ ☐ ☐ ☐ |
| 9 | `vitamin_c` | Vitamin C | RI + UL | ☐ ☐ ☐ ☐ |
| 10 | `vitamin_d` | Vitamin D | RI + UL | ☐ ☐ ☐ ☐ |
| 11 | `vitamin_d3` | Vitamin D3 | RI + UL — verify whether to merge with `vitamin_d` | ☐ ☐ ☐ ☐ |
| 12 | `vitamin_e` | Vitamin E | RI + UL — verify alpha-tocopherol vs total | ☐ ☐ ☐ ☐ |
| 13 | `vitamin_k2` | Vitamin K2 | RI + UL — most regulators publish K total, not K2-only | ☐ ☐ ☐ ☐ |
| 14 | `calcium` | Calcium | RI + UL | ☐ ☐ ☐ ☐ |
| 15 | `iron` | Iron | RI + UL — verify menstruating-female RI | ☐ ☐ ☐ ☐ |
| 16 | `magnesium` | Magnesium | RI + UL — verify supplemental vs total | ☐ ☐ ☐ ☐ |
| 17 | `zinc` | Zinc | RI + UL | ☐ ☐ ☐ ☐ |
| 18 | `iodine` | Iodine | RI + UL — pregnancy uplift critical | ☐ ☐ ☐ ☐ |
| 19 | `selenium` | Selenium | RI + UL | ☐ ☐ ☐ ☐ |
| 20 | `copper` | Copper | RI + UL | ☐ ☐ ☐ ☐ |
| 21 | `omega_3` | Omega-3 (EPA+DHA) | AI / no formal RDA — verify treatment as AI | ☐ ☐ ☐ ☐ |

**Promotion gate**: After all rows are signed, change `_meta.status` in each file from `"provisional_bootstrap"` to `"stable"`.

---

## 2. Caution and interaction logic

**Files**: `backend-api/app/analysis/engine.py`, `backend-api/app/analysis/rules/1.0.0-*.json` (per-nutrient `interactions: []`)

Most nutrients currently have `"interactions": []` (empty). Reviewer should populate clinically meaningful interactions, especially:

| Interaction | Severity | Notes for reviewer |
|---|---|---|
| Vitamin K + warfarin / anticoagulants | high | Most-cited interaction. Currently not flagged. |
| Calcium + iron (absorption competition) | caution | Take 2+ hours apart. |
| Calcium + thyroid medication | caution | Take 4 hours apart. |
| Iron + tetracycline / fluoroquinolone antibiotics | caution | Reduces absorption. |
| Iron + calcium / dairy | caution | Reduces iron absorption. |
| Magnesium + bisphosphonates / quinolones | caution | Reduces drug absorption. |
| Zinc + copper (long-term high zinc) | caution | Causes copper depletion. |
| Vitamin B6 + L-DOPA | caution | Reduces L-DOPA effectiveness. |
| Vitamin E + anticoagulants | caution | Bleeding risk at high doses. |
| Folate + methotrexate | caution | Antagonizes methotrexate effect. |
| Iodine + amiodarone / lithium | caution | Thyroid interaction. |

**Action**: Reviewer fills in additional interactions or marks the list complete for MVP scope.

---

## 3. Pregnancy and breastfeeding warnings

**File**: `backend-api/app/analysis/rules/1.0.0-*.json` `per_life_stage.pregnant`, `per_life_stage.lactating`

Reviewer confirms:

- All per-stage RI and UL values for `pregnant` and `lactating` match regulator guidance.
- Specifically high-risk:
  - Vitamin A — UL must NOT exceed teratogenic threshold (~3000 mcg RAE / 10000 IU).
  - Iodine — pregnancy RI is meaningfully higher (~220–250 mcg vs 150 mcg adult).
  - Folate — pregnancy RI is higher (~600 mcg DFE).
  - Iron — pregnancy RI is higher (~27 mg vs 18 mg).
  - Vitamin D — same RI but verify regulator's pregnancy stance.

| Reviewer confirms | Sign-off |
|---|---|
| Vitamin A pregnancy UL is teratogenic-safe | ☐ |
| Pregnancy + lactating RI uplifts are correct in all 4 source files | ☐ |
| Per-life-stage UL values for child/teen are appropriately reduced | ☐ |

---

## 4. Condition and medication caution coverage

**Currently**: not implemented at the data level. The `analysis_results.interaction_warnings` array is populated by `interactions[]` in the rules JSON, but the system does not yet cross-reference `profile.medications` or `profile.conditions` against ingredient warnings.

**Action for reviewer**: confirm that the MVP launch can ship with caution coverage limited to interactions defined in the rules JSON, with the explicit disclaimer that the system does not claim comprehensive interaction screening.

| Decision | Sign-off |
|---|---|
| MVP can ship with limited caution coverage + disclaimer | ☐ |

---

## 5. User-facing copy and disclaimer

**File**: `backend-api/app/services/ai_service.py` line 42

Current disclaimer:
> "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."

Reviewer confirms this language is acceptable for the Korean market and meets:
- 의료기기법 / 식품위생법 boundaries (no diagnostic claim, no treatment claim)
- Equivalent disclaimer text in EN, JA, ZH should be added before non-Korean launch (currently the disclaimer is only Korean)

| Reviewer confirms | Sign-off |
|---|---|
| Korean disclaimer text is medically and legally safe | ☐ |
| Suggested EN/JA/ZH equivalents drafted | ☐ |

Run `/safety-copy-review` skill on every user-visible health string before sign-off.

---

## 6. AI assistant prompt safety constraints

**File**: `backend-api/app/services/ai_service.py` `SYSTEM_PROMPT` (around line 16)

Current constraints (selected):
- "Always recommend professional consultation for medication decisions"
- Non-diagnostic
- Empathetic, not clinical-heavy

Reviewer confirms:
- Prompt cannot make absolute claims ("이 영양제는 안전합니다")
- Prompt cannot recommend dosing changes without "전문가와 상담" framing
- Prompt cannot diagnose conditions
- Prompt cannot prescribe medications

| Reviewer confirms | Sign-off |
|---|---|
| AI prompt blocks diagnostic, prescriptive, and absolute language | ☐ |
| Sample AI outputs reviewed for actual safety (5–10 generated explanations) | ☐ |

---

## 7. Promotion procedure

When all sections above are fully signed:

1. In each `1.0.0-{kdca,nih,cns,mhlw}.json`, change `_meta.status` from `"provisional_bootstrap"` to `"stable"`.
2. Bump `_meta.rules_version` from `"1.0.0"` to `"1.0.0-stable"` (or `"1.1.0"` if substantive value changes).
3. Append a portfolio-log entry naming the reviewer(s), date, and any conditions or limitations.
4. Mark blocker B005 (medical review) as resolved in `.claude/state/blockers.json`.
5. Re-run the launch analysis matrix (`backend-api/tests/test_analysis_matrix_e2e.py`) — every persona × product case must still pass after value changes.

---

## Out of scope for this checklist

- OCR accuracy (engineering metric, see `docs/product/release-criteria.md`)
- Backend hosting / SLA (engineering)
- Privacy and PII handling (legal review, not medical)
- Marketing claims on store pages (separate compliance pass)
