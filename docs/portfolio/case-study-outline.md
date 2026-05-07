# Case Study Outline

NUTRISENSE를 최종 포트폴리오 글로 정리할 때 사용할 구조 초안이다. 개발이 진행되면서 섹션별 근거 링크와 사례를 보강한다.

## Working Title

NUTRISENSE: Apple Health 회복 데이터와 보충제 스택을 연결하는 AI condition assistant

## 1. Problem

- 활동적인 사용자는 Apple Watch, 수면, HRV, 운동 기록, 보충제 섭취를 따로 관리한다.
- 원시 biometric number와 보충제 라벨 정보는 많지만, "오늘 내 몸 상태를 어떻게 봐야 하는지"와 "내 stack에서 무엇을 조심해야 하는지"를 함께 설명하는 경험은 부족하다.
- supplement label OCR만으로는 차별화가 약하고, 건강/보충제 AI output은 안전한 근거와 제한이 필요하다.

## 2. Product Direction

- 초기 OCR 중심 label assistant에서 recovery + supplement-stack assistant로 pivot.
- OCR은 supplement stack 입력을 빠르게 하는 sub-feature로 재정의.
- daily read를 중심으로 recovery summary, possible contributing factors, stack overlap/excess/caution, conservative next steps를 한 화면에서 설명.
- AI assistant는 analyzer가 아니라 deterministic outputs와 reviewed evidence를 설명하는 layer로 제한.

## 3. System Architecture

- Mobile-first Expo / React Native app.
- FastAPI backend for OCR, normalization, supplement analysis, recovery analysis, evidence retrieval, AI assistant.
- Supabase / Postgres for schema, RLS, wearable metrics, recovery summaries, evidence cards, review queue, AI assistant sessions.
- Evidence Library and pharmacist/expert review workflow.
- HealthKit-first wearable data path, with future Garmin/Strava adapters deferred.

## 4. Core Technical Decisions

### Deterministic first, AI second

- Supplement analysis and recovery analysis are deterministic and testable.
- AI receives analyzer outputs and curated evidence, then explains them conservatively.
- Evidence: `backend-api/app/analysis/`, `backend-api/app/recovery/`, `backend-api/app/services/ai_service.py`

### Multilingual OCR as input convenience

- Gemini 2.5 Flash handles multilingual label extraction.
- DB-backed matcher and multilingual aliases convert OCR rows into canonical ingredient ids.
- OCR result remains reviewable by the user.
- Evidence: `backend-api/app/services/gemini_extractor.py`, `backend-api/app/services/normalization.py`, `nutriSenseApp/app/ocr-review.tsx`

### Reviewed evidence gate

- AI can only cite reviewed evidence cards passed into context.
- Draft cards remain useful for authoring but do not reach user-facing AI output.
- Evidence: `backend-api/app/services/evidence_service.py`, `docs/product/evidence-library.md`

### Multi-tool development harness

- Claude Code, Codex, and Gemini CLI share agent roles, skills, state files, and portfolio logs.
- Portfolio Curator separates factual logging from portfolio-ready curation.
- Evidence: `docs/product/harness-multi-tool.md`, `docs/harness/portfolio-curator.md`, `.claude/state/`

## 5. Implementation Timeline

- **2026-04-11**: Project OS, docs/product canon, backend/supabase scaffold, initial OCR provider decision.
- **2026-04-27**: Project file recovery, Gemini OCR VLM primary extractor, platform-aware Supabase auth storage.
- **2026-04-28**: Autonomous core loop, analysis rules, multilingual aliases, E2E pipeline, Supabase seed consolidation.
- **2026-04-29**: Full login -> scan -> review -> analyze -> save audit; theme/auth/provider wiring fixes.
- **2026-05-01**: Backend reliability fixes, DB-backed normalization, stricter fuzzy threshold, cloudflared tunnel.
- **2026-05-02**: Demographic-aware analysis, rules expansion, DSLD catalog enrichment, localized canonical names, docs drift cleanup.
- **2026-05-03**: Security/dependency readiness, OCR corpus harness, analysis matrix, medical review checklist, Groq provider switch.
- **2026-05-04**: Product pivot to recovery + supplement-stack assistant, multi-tool harness, recovery/evidence schema and analyzer.
- **2026-05-05**: Live recovery/evidence/AI e2e, mobile scaffolds, backend/mobile test precision pass.
- **2026-05-06**: Portfolio Curator harness and migration of existing portfolio log into curated portfolio materials.

## 6. Reliability and Verification Story

- Backend tests grew from core OCR/analysis coverage into service/route/AI persistence tests.
- Mobile Jest setup added render and helper tests for HealthKit permission, recent-state capture, OCR review, profile setup, add-supplement, front-scan, result-summary utilities.
- Live e2e probes validated real Supabase, cloudflared backend, synthetic wearable history, recovery analyzer, and AI explain route.
- Test debt is explicitly tracked instead of hidden: real HealthKit native call still requires development build and iPhone.

## 7. UX and Safety Story

- User-facing copy avoids diagnosis, treatment, prescription, or single-supplement biometric promises.
- Result summary safety copy is extracted into testable pure helpers.
- Recent subjective state is treated as a peer signal alongside wearable data.
- HealthKit permission UX explains scope and fallback states instead of only requesting access.

## 8. What This Shows In A Portfolio

- Product strategy: pivoted from a narrower OCR identity to a stronger daily recovery assistant while preserving existing technical assets.
- Architecture: separated deterministic analysis, evidence retrieval, AI explanation, and persistence audit.
- Engineering rigor: turned user-reported failures into systematic backend/mobile/test improvements.
- AI engineering: used AI where explanation is valuable, but bounded it with deterministic rules and reviewed evidence.
- Harness design: built a multi-agent development operating system with shared instructions, state, skills, logs, and portfolio curation.

## 9. Open Debt To Mention Honestly

- Real HealthKit native integration still requires dev build / EAS Build and physical iPhone verification.
- OCR corpus needs 30 real label cases to make precision/recall tests meaningful.
- Pharmacist/expert reviewer pool and compensation model remain external blockers.
- Some catalog aliases and category/unit metadata still require curator review.
- Mobile E2E/Detox is not yet configured.

## 10. Evidence Links

- Product canon: `docs/product/product-vision.md`, `docs/product/system-architecture.md`, `docs/product/ux-principles.md`
- Pipeline and safety: `docs/product/pipeline-contract.md`, `docs/product/engine-rules.md`, `docs/product/evidence-library.md`, `docs/product/pharmacist-review.md`
- Harness: `docs/product/harness-multi-tool.md`, `docs/harness/portfolio-curator.md`
- State: `.claude/state/project-state.json`, `.claude/state/session-brief.md`, `.claude/state/blockers.json`
- Portfolio: `docs/product/portfolio-log.md`, `docs/portfolio/development-journal.md`
- Backend: `backend-api/app/analysis/`, `backend-api/app/recovery/`, `backend-api/app/services/`
- Mobile: `nutriSenseApp/app/`, `nutriSenseApp/lib/`, `nutriSenseApp/__tests__/`
- Data: `supabase/migrations/`, `supabase/seed/`

