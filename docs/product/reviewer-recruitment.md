# Pharmacist / Expert Reviewer Recruitment

> Created 2026-05-04 to track Blocker B014 (reviewer pool identification). The product cannot ship first-open without at least one pharmacist + one clinical nutritionist signing off on the seed Evidence Library and supplement caution copy. This document captures **what we are looking for**, **how to find them**, and **what we offer**.

## Why we need reviewers

NUTRISENSE makes statements about supplements, recovery signals, and medication interactions. Even framed conservatively, those statements carry liability. The pharmacist / expert review layer (`docs/product/pharmacist-review.md`) gates every user-facing claim:
- Evidence Library cards (B013)
- Safety copy templates (KDCA / NIH / CNS / MHLW reference values)
- Supplement caution rules + medication-supplement caution strings
- Per-regulator reference value sign-off (`docs/product/medical-review-checklist.md`)

Without reviewers, no card can become `reviewed`, no AI response can cite evidence, and the product cannot ship first-open in good faith.

## What we are looking for at first-open

**Minimum viable reviewer pool:** 1 + 1.

| Role | Count | Credential | Jurisdiction familiarity |
|---|---|---|---|
| Pharmacist (약사) | 1 | KR pharmacist license | KDCA, 식품의약품안전처 (MFDS) |
| Clinical nutritionist / RD | 1 | KR-certified clinical nutritionist OR registered dietitian with sports / recovery focus | KDRI, sports nutrition guidelines |

Optional but recommended:

| Role | Count | Why |
|---|---|---|
| Sports medicine physician | 1 (consulting) | Adds physician credential weight; route high-risk caution copy here |
| Regulatory affairs (KR supplements / 건강기능식품) | 1 (consulting) | Validates per-source regulator value mapping |

## What we are NOT looking for

- A reviewer of every single AI response (the system gates artifacts, not per-call outputs)
- A 24/7 on-call clinician
- An influencer or brand-affiliated person — independence matters
- A reviewer without active credentials (lapsed license is a no)

## What reviewers do

Concretely, in order of effort:

1. **Initial seed Evidence Library** (one-time, ~15–25 cards): review the topic, claim, recommended_response, source references, evidence_level. Approve, request changes, or reject.
2. **Per-source reference value sign-off** (one-time per source × category, see `medical-review-checklist.md`): review the RDA / UL / per-life-stage values for KDCA / NIH / CNS / MHLW.
3. **Safety copy templates** (one-time, ~30–50 strings): the user-facing copy that the safety-copy layer renders. Approve / reject.
4. **Ongoing**: re-review every 12 months, plus regulator-update-driven re-reviews.

Estimated initial commitment: ~10–20 hours over 2–4 weeks for the pharmacist, ~6–10 hours for the clinical nutritionist.

## What we offer

To be decided by founder. Options:

| Model | Pros | Cons |
|---|---|---|
| Volunteer / friend-of-founder | Zero cost; fastest to start | Slow; reviewer's incentive to maintain quality is weak; ethically gray for medical credentialed work |
| Per-card / per-template fee | Aligned incentives; clear scope | Requires upfront capital; need to fix per-unit price |
| Monthly retainer | Predictable for both sides | More expensive; less incentive on volume |
| Equity (advisor) | Long-term alignment; founder-friendly | Slow legal; reviewer may not want equity in a pre-launch product |
| Hybrid (small retainer + per-review bonus) | Balances predictability + volume | Most paperwork |

**Recommendation for first-open**: **Per-card / per-template fee** with a clear scope-of-work doc. ~₩50,000–100,000 per card (depending on complexity), ~₩30,000 per template. Post-first-open, transition to a monthly retainer for re-reviews.

This must be confirmed by the founder + logged in `portfolio-log.md` before any reviewer is contacted.

## How to find them

In rough order of likelihood + speed:

1. **Direct network** — founder's pharmacist / RD contacts. Highest signal, fastest.
2. **University networks** — Korean university pharmacy / nutrition departments. Reach out to professors who supervise students; they often know practicing pharmacists open to part-time work.
3. **Professional associations**:
   - 대한약사회 (Korean Pharmaceutical Association)
   - 한국영양학회 (Korean Nutrition Society)
   - 한국스포츠영양학회 (Korean Society of Sports Nutrition)
4. **Cold outreach with samples** — reach out to authors of Korean-language sports-nutrition articles (Naver Post, brunch, YouTube) with a short pitch + sample card.

## Pitch template (Korean)

(Draft — not yet sent. Founder to revise voice.)

> 안녕하세요 [이름] 약사님 / 영양사님,
>
> 저희는 NUTRISENSE라는 운동인 대상 회복 + 영양제 컨디션 비서를 만들고 있습니다. Apple Watch 데이터와 사용자의 영양제 스택을 함께 분석해 보수적이고 근거 기반의 설명을 제공합니다.
>
> 제품의 신뢰 레이어로 약사 / 임상영양사 검토 단계를 두고 있어, 저희가 작성하는 근거 카드와 안전 카피를 검토해 주실 분을 찾고 있습니다. 검토 권한은 사용자 개별 응답이 아니라 카드 / 템플릿 단위입니다 — 즉 한 번 검토하면 다수 사용자에게 적용됩니다.
>
> 초기 작업량은 약 10–20시간 정도이고, 카드당 / 템플릿당 단가로 진행할 계획입니다. 이후에는 분기별 재검토 형태로 유지됩니다.
>
> 관심 있으시면 짧게 통화하거나 샘플 카드 한두 장 보여드릴 수 있습니다.
>
> 감사합니다.

## Outreach checklist

- [ ] Founder confirms compensation model (per-card / retainer / hybrid)
- [ ] Compensation logged in `portfolio-log.md`
- [ ] Pitch template finalized
- [ ] Sample evidence card prepared (e.g. "low_hrv" or "magnesium_and_sleep") for reviewer to evaluate as a work sample
- [ ] At least 5 candidate reviewers identified
- [ ] First conversation scheduled with at least 2

## Verification (B014 exit criteria)

- [ ] At least 1 pharmacist agreed to review and started on the seed Evidence Library
- [ ] At least 1 clinical nutritionist agreed to review and started on the per-source reference values
- [ ] `reviewers` table populated with active reviewer profiles
- [ ] Compensation model logged + agreed in writing
- [ ] At least 1 evidence card has reached `review_status = reviewed` end-to-end (proves the workflow works)

## What this does NOT cover

- The product's legal / compliance review (separate; needs a Korean lawyer familiar with 의료기기 / 식품 vs supplement boundary)
- App Store / Play Store metadata review (handled by qa-release before submission)
- Per-user response review (out of scope by design — see `pharmacist-review.md`)

## References

- `docs/product/pharmacist-review.md` — review workflow + queue routing
- `docs/product/evidence-library.md` — what cards look like
- `docs/product/medical-review-checklist.md` — per-nutrient sign-off matrix
- `.claude/agents/pharmacist-review-agent.md` — runtime agent that enforces the workflow
- `.claude/state/blockers.json` — B014 entry
