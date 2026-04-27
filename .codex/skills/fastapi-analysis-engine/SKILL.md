---
name: fastapi-analysis-engine
description: Build or change FastAPI analysis services—routes, models, validation, scoring logic, and tests—with stable API contracts.
---

# FastAPI analysis engine

Use this skill for work in `/backend-api` (planned): supplement combination scoring, OCR normalization endpoints, and recommendations exposed via HTTP.

## NUTRISENSE-specific rules

- **No business rules in the mobile app.** All scoring and classification logic lives in `/backend-api`.
- Analysis output maps to: **reduce**, **keep**, or **consider adding** — deterministic rules first; AI explanation layer explains, does not override.
- Threshold values (RDA, UL, caps) are explicit constants or config, not magic numbers.
- Never log raw supplement label images or raw health payloads.

## API design

- Pydantic request/response models; validate at the boundary; reject ambiguous health payloads early.
- Pure scoring in testable functions; HTTP handlers stay thin.
- Additive JSON fields for mobile clients; document breaking changes in `docs/product/portfolio-log.md` before deploying.
- Consistent error shapes and status codes throughout.

## Implementation

- Avoid blocking the event loop on CPU-heavy logic; use background tasks if needed.
- Supabase service role access stays on this server only; never in `nutriSenseApp/`.
- JWT validation for mobile tokens uses Supabase public key; document the approach.

## OCR normalization endpoint

- Accept raw OCR text; return structured ingredients with per-item confidence scores.
- Confidence below threshold surfaced to mobile — never silently promoted.
- Pipeline steps independently unit-testable.

## Testing

- Unit tests: scoring logic, threshold behavior, edge cases (zeros, missing fields, out-of-range values).
- Integration tests: OCR normalize and analyze-combination routes if the repo has a harness.

## Done when

Behavior covered by tests or marked experimental. Mobile clients can integrate without guessing field meanings. Breaking changes logged before deployment.
