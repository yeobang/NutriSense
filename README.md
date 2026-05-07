# NUTRISENSE

**Tagline**: Today's recovery, your stack, one read.

NUTRISENSE is a **mobile-first AI recovery and supplement-stack assistant for active users** — runners, cyclists, lifters, anyone who exercises and tracks their body. The product reads Apple Watch / Apple Health recovery data, takes the user's current supplement stack, factors in profile, conditions, medications, and recent subjective state, and produces a conservative, evidence-grounded reading of how the body is doing today and which stack items deserve a second look.

## What it is

- A wearable-data-first AI condition assistant (sleep, HR, resting HR, HRV, training load, optional respiration)
- A supplement-stack manager: stack, daily intake totals, overlap / excess / deficiency hints, caution flags
- A multilingual ingredient normalizer (KR / EN / JP / CN) **as a sub-feature** that supports fast supplement-stack input via OCR or imported / foreign products
- An evidence-informed assistant grounded in a curated Evidence Library and pharmacist-reviewed safety copy

## What it is NOT

- A diagnosis or treatment tool
- A medical device or replacement for clinicians
- A supplement marketplace, subscription, or generic wellness super-app
- A "label translation app" — multilingual OCR is an input convenience, not the identity
- An automatic latest-paper recommender — research enters only through the curated Evidence Library

## Core user flow

```
Connect Apple Health / Apple Watch (sleep, HR, RHR, HRV, workouts)
  → Build / edit supplement stack (manual entry OR OCR from a label photo)
  → (Optional) capture recent state (fatigue, poor sleep, stress, soreness, low appetite)
  → Open today's read:
      Wearable Recovery Analysis (deterministic baseline comparison)
    + Supplement Stack Analysis  (deterministic overlap / excess / caution)
    + Evidence Library retrieval (curated, reviewed cards)
    + Profile + conditions + medications + recent state
        → AI Condition Assistant assembles the context
        → Conservative, evidence-grounded summary + practical next steps
        → Professional consultation flag when appropriate
```

## Repository layout

```
nutriSenseApp/          ← Primary product surface (Expo / React Native)
backend-api/            ← FastAPI: OCR pipeline, normalization, recovery engine,
                          evidence service, AI Condition Assistant
supabase/               ← Schema, migrations, RLS policies, seeds
v0-nutrisense-ui-design/← Design reference ONLY — not the production implementation
docs/product/           ← Product canon: vision, architecture, UX, engine rules,
                          wearable-recovery-spec, evidence-library, pharmacist-review,
                          healthkit-dev-build, release criteria
docs/portfolio/         ← Korean portfolio source material (curated)
.claude/ .codex/ .gemini/← Multi-tool harness (agents + skills + state)
```

## Quick start

| Package | How to start |
|---------|--------------|
| `nutriSenseApp/` | `npm install && npx expo start` (see `nutriSenseApp/README.md`) |
| `backend-api/` | `pip install -r requirements.txt && uvicorn app.main:app --reload` |
| `supabase/` | `supabase db push --linked --include-all` (or local dev with `supabase start`) |

Each package has its own README / setup instructions; this root file is the index.

## Status (as of 2026-05-07)

- **Backend**: Recovery engine `recovery-1.0.0` shipped, evidence service review-gated, AI Condition Assistant grounded in recovery + evidence + cited cards, 350+ pytest pass.
- **Mobile**: 22 Jest suites / 160 tests pass; HealthKit module extracted (`lib/healthkit.ts`); B010 dev-build install pending (`docs/product/healthkit-dev-build.md`).
- **Schema**: 5 new migrations applied to live Supabase (wearable rollup / evidence cards / AI sessions / immutable trigger fix / recent-state extend).
- **External blockers**: real Apple Watch e2e (B010 EAS dev build), pharmacist reviewer pool (B014), backend hosting decision (B004), provisional rule promotion via medical review (B005).

## Key rules (load these first)

1. **No deterministic logic in the mobile app** — recovery, comparison, caution detection, and AI grounding live in `backend-api`. The app renders results.
2. **AI output never appears without the disclaimer** — every AI surface must include: `"이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."`
3. **Conservative by default** — uncertainty-aware language; "may", "consider", "review with"; never "this means".
4. **Evidence Library is review-gated** — only `review_status='reviewed'` cards reach the user.
5. **OCR review is mandatory** — never auto-commit OCR results past the user review screen.
6. **Per-day rollups only** — the mobile app never POSTs per-minute samples to the backend.
7. **Korean UX tone** — `"~할 수 있습니다"` framing over prescriptive claims.

## Coding principles

Read [`docs/contributor-principles.md`](docs/contributor-principles.md) before any non-trivial work:
1. **Think before coding** — surface assumptions and tradeoffs; ask if unclear.
2. **Simplicity first** — minimum code; no speculative abstractions.
3. **Surgical changes** — every changed line must trace to the user's request.
4. **Goal-driven execution** — define a verification checkpoint for each step.

## References

- Product intent: [`docs/product/product-vision.md`](docs/product/product-vision.md)
- Wearable signal taxonomy + retention: [`docs/product/wearable-recovery-spec.md`](docs/product/wearable-recovery-spec.md)
- Evidence Library: [`docs/product/evidence-library.md`](docs/product/evidence-library.md)
- Pharmacist review process: [`docs/product/pharmacist-review.md`](docs/product/pharmacist-review.md)
- HealthKit dev build (B010): [`docs/product/healthkit-dev-build.md`](docs/product/healthkit-dev-build.md)
- Pipeline contract (5 stages): [`docs/product/pipeline-contract.md`](docs/product/pipeline-contract.md)
- Release criteria: [`docs/product/release-criteria.md`](docs/product/release-criteria.md)
- Multi-tool harness: [`docs/product/harness-multi-tool.md`](docs/product/harness-multi-tool.md)
- Portfolio curator: [`docs/harness/portfolio-curator.md`](docs/harness/portfolio-curator.md)
- Agent definitions: [`AGENTS.md`](AGENTS.md), [`.claude/agents/`](.claude/agents/)
