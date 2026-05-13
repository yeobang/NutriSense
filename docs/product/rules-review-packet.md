# Pharmacist / clinical-nutritionist review packet (B005)

> **All four reference files are currently `status: provisional_bootstrap`.** They drive the deterministic supplement-stack analyzer (Stage 4) and ship inside the app, but no rule may be promoted to `stable` until a credentialed reviewer signs the marking sheet at the bottom of this document and that signature is captured in the per-rule audit metadata.

## What you are reviewing

- **20 nutrients** × **4 reference sources** (KDCA / NIH / CNS / MHLW).
- Per-life-stage **Reference Intake (RI)** values: child / teen / adult / senior / pregnant / lactating.
- Per-life-stage **Upper Limit (UL)** values; UL of `—` means no UL is established for that life stage in that source — the analyzer will NOT raise `ABOVE_UPPER_LIMIT` for that stage. Confirm that's the intended behavior.
- Recorded **interactions** (drugs, other nutrients, conditions) across the four sources.

## How to mark up

For each (nutrient, source) cell in the marking sheet at the end:

- ✅ **APPROVED** — value is current and correct vs the cited reference document.
- ✏️ **EDIT** — note the corrected value + life stage + UL/RI in the comment column.
- 🔍 **VERIFY** — value looks plausible but a primary-source check is required before approval.
- ❌ **REJECT** — value is wrong or unsafe; comment with the reason and a replacement.

Once every cell in a column is APPROVED (or EDITED + re-confirmed), promote that source's rule file from `status: provisional_bootstrap` to `status: stable` in the file's `_meta`, set `_meta.reviewed_by` and `_meta.reviewed_at`, and bump `rules_version`.

## Source legend

- **KDCA** — Korea Disease Control and Prevention Agency (KDRI 2020)
- **NIH** — US NIH Office of Dietary Supplements
- **CNS** — Chinese Nutrition Society (DRIs)
- **MHLW** — Japanese Ministry of Health, Labour and Welfare (DRIs)

---

## Biotin (`biotin`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 15 | 12 | 20 | 30 |
| teen | 25 | 25 | 35 | 50 |
| adult | 30 | 30 | 40 | 50 |
| senior | 30 | 30 | 40 | 50 |
| pregnant | 30 | 30 | 40 | 50 |
| lactating | 35 | 35 | 45 | 50 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | — | — | — | — |
| teen | — | — | — | — |
| adult | — | — | — | — |
| senior | — | — | — | — |
| pregnant | — | — | — | — |
| lactating | — | — | — | — |

---

## Calcium (`calcium`)

- Unit: **mg**
- Interactions across sources: ?::?::caution

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 700 | 850 | 700 | 550 |
| teen | 1000 | 1300 | 1000 | 900 |
| adult | 800 | 1000 | 900 | 700 |
| senior | 1000 | 1200 | 1000 | 700 |
| pregnant | 1000 | 1000 | 1100 | 800 |
| lactating | 1000 | 1000 | 1000 | 800 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 2500 | 2500 | 2000 | 2500 |
| teen | 3000 | 3000 | 2000 | 2500 |
| adult | 2500 | 2500 | 2000 | 2500 |
| senior | 2000 | 2000 | 2000 | 2500 |
| pregnant | 2500 | 2500 | 2000 | 2500 |
| lactating | 2500 | 2500 | 2000 | 2500 |

---

## Copper (`copper`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 600 | 700 | 600 | 500 |
| teen | 800 | 890 | 800 | 800 |
| adult | 800 | 900 | 800 | 800 |
| senior | 800 | 900 | 800 | 800 |
| pregnant | 930 | 1000 | 900 | 900 |
| lactating | 1280 | 1300 | 1400 | 1400 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 5000 | 5000 | 4000 | 3000 |
| teen | 8000 | 8000 | 7000 | 7000 |
| adult | 10000 | 10000 | 8000 | 7000 |
| senior | 10000 | 10000 | 8000 | 7000 |
| pregnant | 10000 | 10000 | 8000 | 7000 |
| lactating | 10000 | 10000 | 8000 | 7000 |

---

## Folate (`folate`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 220 | 200 | 250 | 200 |
| teen | 400 | 400 | 400 | 240 |
| adult | 400 | 400 | 400 | 240 |
| senior | 400 | 400 | 400 | 240 |
| pregnant | 620 | 600 | 600 | 480 |
| lactating | 550 | 500 | 550 | 340 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 400 | 400 | 400 | 400 |
| teen | 900 | 800 | 800 | 900 |
| adult | 1000 | 1000 | 1000 | 1000 |
| senior | 1000 | 1000 | 1000 | 1000 |
| pregnant | 1000 | 1000 | 1000 | 1000 |
| lactating | 1000 | 1000 | 1000 | 1000 |

---

## Iodine (`iodine`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 110 | 120 | 90 | 100 |
| teen | 150 | 150 | 120 | 140 |
| adult | 150 | 150 | 120 | 130 |
| senior | 150 | 150 | 120 | 130 |
| pregnant | 240 | 220 | 230 | 240 |
| lactating | 340 | 290 | 240 | 270 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 800 | 600 | 400 | 1000 |
| teen | 1600 | 900 | 600 | 3000 |
| adult | 2400 | 1100 | 600 | 3000 |
| senior | 2400 | 1100 | 600 | 3000 |
| pregnant | 2400 | 1100 | 600 | 2000 |
| lactating | 2400 | 1100 | 600 | 2000 |

---

## Iron (`iron`)

- Unit: **mg**
- Interactions across sources: ?::?::caution

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 9 | 8 | 10 | 5 |
| teen | 14 | 13 | 16 | 10 |
| adult | 14 | 13 | 16 | 9 |
| senior | 9 | 8 | 12 | 7 |
| pregnant | 27 | 27 | 27 | 16 |
| lactating | 14 | 10 | 24 | 11 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 40 | 40 | 25 | 25 |
| teen | 45 | 45 | 40 | 40 |
| adult | 45 | 45 | 42 | 45 |
| senior | 45 | 45 | 42 | 45 |
| pregnant | 45 | 45 | 42 | 45 |
| lactating | 45 | 45 | 42 | 45 |

---

## Magnesium (`magnesium`)

- Unit: **mg**
- Interactions across sources: ?::?::info

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 130 | 100 | 100 | 100 |
| teen | 360 | 380 | 320 | 335 |
| adult | 320 | 370 | 330 | 305 |
| senior | 320 | 370 | 330 | 305 |
| pregnant | 360 | 360 | 370 | 345 |
| lactating | 320 | 320 | 330 | 305 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 110 | 110 | 350 | 350 |
| teen | 350 | 350 | 700 | 350 |
| adult | 350 | 350 | 700 | 350 |
| senior | 350 | 350 | 700 | 350 |
| pregnant | 350 | 350 | 700 | 350 |
| lactating | 350 | 350 | 700 | 350 |

---

## Omega-3 (`omega_3`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 700 | 700 | 500 | 1000 |
| teen | 1000 | 1300 | 800 | 1700 |
| adult | 1100 | 1400 | 1000 | 1800 |
| senior | 1100 | 1400 | 1000 | 1800 |
| pregnant | 1400 | 1400 | 1300 | 1800 |
| lactating | 1300 | 1300 | 1100 | 1800 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 1500 | — | — | — |
| teen | 2000 | — | — | — |
| adult | 3000 | — | — | — |
| senior | 3000 | — | — | — |
| pregnant | 3000 | — | — | — |
| lactating | 3000 | — | — | — |

---

## Selenium (`selenium`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 40 | 40 | 40 | 20 |
| teen | 60 | 55 | 60 | 30 |
| adult | 60 | 55 | 60 | 27.5 |
| senior | 60 | 55 | 60 | 27.5 |
| pregnant | 64 | 60 | 65 | 32.5 |
| lactating | 70 | 70 | 78 | 47.5 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 200 | 280 | 200 | 150 |
| teen | 400 | 400 | 400 | 350 |
| adult | 400 | 400 | 400 | 350 |
| senior | 400 | 400 | 400 | 350 |
| pregnant | 400 | 400 | 400 | 350 |
| lactating | 400 | 400 | 400 | 350 |

---

## Vitamin A (`vitamin_a`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 450 | 400 | 500 | 500 |
| teen | 750 | 800 | 700 | 775 |
| adult | 725 | 800 | 750 | 775 |
| senior | 650 | 800 | 750 | 775 |
| pregnant | 720 | 770 | 770 | 780 |
| lactating | 1140 | 1300 | 1300 | 1150 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 1100 | 900 | 1200 | 1200 |
| teen | 2800 | 2800 | 2800 | 2600 |
| adult | 3000 | 3000 | 3000 | 2700 |
| senior | 3000 | 3000 | 3000 | 2700 |
| pregnant | 3000 | 3000 | 3000 | 2700 |
| lactating | 3000 | 3000 | 3000 | 2700 |

---

## Vitamin B1 (`vitamin_b1`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 0.7 | 0.6 | 0.8 | 0.8 |
| teen | 1.1 | 1.15 | 1.3 | 1.3 |
| adult | 1.15 | 1.15 | 1.3 | 1.25 |
| senior | 1.15 | 1.15 | 1.3 | 1.15 |
| pregnant | 1.5 | 1.4 | 1.5 | 1.3 |
| lactating | 1.5 | 1.4 | 1.6 | 1.4 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | — | — | — | — |
| teen | — | — | — | — |
| adult | — | — | — | — |
| senior | — | — | — | — |
| pregnant | — | — | — | — |
| lactating | — | — | — | — |

---

## Vitamin B12 (`vitamin_b12`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 1.5 | 1 | 1 | 1.1 |
| teen | 2.4 | 2.4 | 2.4 | 2.4 |
| adult | 2.4 | 2.4 | 2.4 | 2.4 |
| senior | 2.4 | 2.4 | 2.4 | 2.4 |
| pregnant | 2.6 | 2.6 | 2.9 | 2.8 |
| lactating | 2.8 | 2.8 | 3.2 | 3.2 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | — | — | — | — |
| teen | — | — | — | — |
| adult | — | — | — | — |
| senior | — | — | — | — |
| pregnant | — | — | — | — |
| lactating | — | — | — | — |

---

## Vitamin B2 (`vitamin_b2`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 0.9 | 0.6 | 0.8 | 0.9 |
| teen | 1.35 | 1.15 | 1.3 | 1.55 |
| adult | 1.35 | 1.2 | 1.3 | 1.4 |
| senior | 1.25 | 1.2 | 1.3 | 1.15 |
| pregnant | 1.6 | 1.4 | 1.5 | 1.7 |
| lactating | 1.7 | 1.6 | 1.7 | 1.8 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | — | — | — | — |
| teen | — | — | — | — |
| adult | — | — | — | — |
| senior | — | — | — | — |
| pregnant | — | — | — | — |
| lactating | — | — | — | — |

---

## Vitamin B3 (`vitamin_b3`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 9 | 8 | 9 | 9 |
| teen | 15 | 15 | 13 | 14 |
| adult | 15 | 15 | 13 | 13.5 |
| senior | 15 | 15 | 13 | 11.5 |
| pregnant | 18 | 18 | 16 | 13.5 |
| lactating | 17 | 17 | 18 | 16.5 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 20 | 15 | 20 | 15 |
| teen | 35 | 30 | 30 | 30 |
| adult | 35 | 35 | 35 | 35 |
| senior | 35 | 35 | 35 | 35 |
| pregnant | 35 | 35 | 35 | 35 |
| lactating | 35 | 35 | 35 | 35 |

---

## Vitamin B6 (`vitamin_b6`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 0.9 | 0.6 | 0.9 | 0.8 |
| teen | 1.45 | 1.25 | 1.4 | 1.25 |
| adult | 1.45 | 1.3 | 1.4 | 1.25 |
| senior | 1.45 | 1.6 | 1.4 | 1.25 |
| pregnant | 2.2 | 1.9 | 2.2 | 1.45 |
| lactating | 2.2 | 2 | 2.4 | 1.55 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 45 | 40 | 40 | 30 |
| teen | 95 | 80 | 50 | 40 |
| adult | 100 | 100 | 60 | 45 |
| senior | 100 | 100 | 60 | 45 |
| pregnant | 100 | 100 | 60 | 45 |
| lactating | 100 | 100 | 60 | 45 |

---

## Vitamin C (`vitamin_c`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 60 | 25 | 45 | 45 |
| teen | 90 | 70 | 95 | 100 |
| adult | 100 | 80 | 100 | 100 |
| senior | 100 | 80 | 100 | 100 |
| pregnant | 110 | 85 | 115 | 110 |
| lactating | 140 | 120 | 150 | 145 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 1200 | 650 | 600 | — |
| teen | 1800 | 1800 | 1700 | — |
| adult | 2000 | 2000 | 2000 | — |
| senior | 2000 | 2000 | 2000 | — |
| pregnant | 2000 | 2000 | 2000 | — |
| lactating | 2000 | 2000 | 2000 | — |

---

## Vitamin D (`vitamin_d`)

- Unit: **IU**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 600 | 600 | 400 | 280 |
| teen | 600 | 600 | 400 | 380 |
| adult | 600 | 600 | 400 | 340 |
| senior | 800 | 800 | 600 | 340 |
| pregnant | 600 | 600 | 400 | 340 |
| lactating | 600 | 600 | 400 | 340 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 2500 | 3000 | 1200 | 1500 |
| teen | 4000 | 4000 | 1600 | 3500 |
| adult | 4000 | 4000 | 2000 | 4000 |
| senior | 4000 | 4000 | 2000 | 4000 |
| pregnant | 4000 | 4000 | 2000 | 4000 |
| lactating | 4000 | 4000 | 2000 | 4000 |

---

## Vitamin E (`vitamin_e`)

- Unit: **mg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 9 | 11 | 9 | 5 |
| teen | 12 | 15 | 14 | 6.5 |
| adult | 12 | 15 | 14 | 6.25 |
| senior | 12 | 15 | 14 | 6.25 |
| pregnant | 12 | 15 | 14 | 6.5 |
| lactating | 15 | 19 | 17 | 7 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 300 | 600 | 300 | 300 |
| teen | 540 | 800 | 700 | 650 |
| adult | 540 | 1000 | 700 | 700 |
| senior | 540 | 1000 | 700 | 700 |
| pregnant | 540 | 1000 | 700 | 650 |
| lactating | 540 | 1000 | 700 | 650 |

---

## Vitamin K2 (`vitamin_k2`)

- Unit: **mcg**
- Interactions across sources: _(none recorded across all 4 sources)_

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 45 | 55 | 50 | 110 |
| teen | 65 | 75 | 75 | 150 |
| adult | 70 | 105 | 80 | 150 |
| senior | 70 | 105 | 80 | 150 |
| pregnant | 70 | 90 | 80 | 150 |
| lactating | 70 | 90 | 80 | 150 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | — | — | — | — |
| teen | — | — | — | — |
| adult | — | — | — | — |
| senior | — | — | — | — |
| pregnant | — | — | — | — |
| lactating | — | — | — | — |

---

## Zinc (`zinc`)

- Unit: **mg**
- Interactions across sources: ?::?::info

**Reference Intake (RI) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 5 | 4 | 5 | 4 |
| teen | 9 | 10 | 10 | 10 |
| adult | 10 | 9 | 10 | 10 |
| senior | 10 | 9 | 10 | 10 |
| pregnant | 11 | 11 | 11 | 12 |
| lactating | 12 | 12 | 12 | 14 |

**Upper Limit (UL) per life stage**

| Life stage | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| child | 12 | 12 | 15 | 20 |
| teen | 30 | 34 | 35 | 40 |
| adult | 35 | 40 | 40 | 40 |
| senior | 35 | 40 | 40 | 40 |
| pregnant | 35 | 40 | 40 | 40 |
| lactating | 35 | 40 | 40 | 40 |

---

## Marking sheet

Tick the cell + add a comment line below the row when the cell is anything other than ✅. Promotion to `stable` happens column by column — a source is only promoted once every row in its column is approved.

| Nutrient | KDCA | NIH | CNS | MHLW |
|---|---|---|---|---|
| **Biotin** | ☐ | ☐ | ☐ | ☐ |
| **Calcium** | ☐ | ☐ | ☐ | ☐ |
| **Copper** | ☐ | ☐ | ☐ | ☐ |
| **Folate** | ☐ | ☐ | ☐ | ☐ |
| **Iodine** | ☐ | ☐ | ☐ | ☐ |
| **Iron** | ☐ | ☐ | ☐ | ☐ |
| **Magnesium** | ☐ | ☐ | ☐ | ☐ |
| **Omega-3** | ☐ | ☐ | ☐ | ☐ |
| **Selenium** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin A** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin B1** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin B12** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin B2** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin B3** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin B6** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin C** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin D** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin E** | ☐ | ☐ | ☐ | ☐ |
| **Vitamin K2** | ☐ | ☐ | ☐ | ☐ |
| **Zinc** | ☐ | ☐ | ☐ | ☐ |

### Reviewer sign-off

- Reviewer name (printed): ____________________________
- Credential / license #: ____________________________
- Jurisdiction (KR / US / CN / JP / other): ____________________________
- Date (YYYY-MM-DD): ____________________________
- Signature: ____________________________

After sign-off, capture the same fields inside each promoted source file's `_meta`:
```json
"_meta": {
    "rules_version": "1.0.1",
    "status": "stable",
    "reviewed_by": "<name>, <credential>",
    "reviewed_at": "YYYY-MM-DD",
    "review_packet_revision": "<git sha of the markdown packet that was signed>"
}
```
