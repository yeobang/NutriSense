# Technology Map

NUTRISENSE에 적용된 기술과 선택 이유를 포트폴리오 관점에서 정리한다. 실제 파일, 테스트, 문서 근거가 확인된 항목만 기록한다.

## Mobile

- **Expo / React Native**: `nutriSenseApp/`가 현재 유일한 production client surface다. Apple Health / HealthKit-first UX와 모바일 daily read 경험을 전제로 한다.
  - Evidence: `nutriSenseApp/app.json`, `nutriSenseApp/app/healthkit-permission.tsx`, `nutriSenseApp/app/recent-state-capture.tsx`
- **Expo Router**: 파일 기반 라우팅으로 scan, OCR review, profile setup, result summary, HealthKit permission 흐름을 구성한다.
  - Evidence: `nutriSenseApp/app/`
- **Jest / Testing Library for React Native**: mobile screen behavior와 helper logic을 테스트한다. HealthKit permission, recent-state capture, OCR review capture, profile setup, add-supplement, front-scan, result-summary helper가 테스트 대상이다.
  - Evidence: `nutriSenseApp/__tests__/`, `nutriSenseApp/package.json`
- **HealthKit dev-build path**: Expo Go는 HealthKit native call을 처리할 수 없으므로 development build / EAS Build 전환이 필요하다.
  - Evidence: `docs/product/healthkit-dev-build.md`, `nutriSenseApp/lib/healthkit.ts`

## Backend

- **FastAPI**: `backend-api/`가 OCR normalization, ingredient standardization, deterministic analysis, recovery analysis, AI assistant route를 담당한다.
  - Evidence: `backend-api/app/main.py`, `backend-api/app/api/routes/`
- **Deterministic supplement analysis**: supplement stack overlap, excess, deficiency, caution logic은 AI가 아니라 backend rules engine에서 처리한다.
  - Evidence: `backend-api/app/analysis/`, `backend-api/app/analysis/rules/`
- **Deterministic recovery analysis**: sleep, resting HR, HRV, training-load, respiration signal을 개인 baseline과 비교해 recovery_status, caution_signals, uncertainty를 계산한다.
  - Evidence: `backend-api/app/recovery/`, `backend-api/tests/test_recovery_engine.py`
- **Service/route test layers**: recovery/evidence/AI 확장 후 service, route, branch tests를 추가해 happy path만 남지 않게 했다.
  - Evidence: `backend-api/tests/test_evidence_service.py`, `backend-api/tests/test_recovery_service.py`, `backend-api/tests/test_routes_recovery.py`, `backend-api/tests/test_ai_service_recovery.py`

## Data

- **Supabase / Postgres**: profiles, supplement stack, OCR sessions, wearable metrics, recovery summaries, evidence cards, review queue, AI assistant sessions의 persistence source of truth다.
  - Evidence: `supabase/migrations/`
- **RLS and migrations as contract**: schema와 access policy는 migrations로 관리한다. live Supabase push와 e2e probe로 recovery stream을 검증했다.
  - Evidence: `supabase/migrations/20260504000100_wearable_recovery_schema.sql`, `supabase/migrations/20260504000200_evidence_review_schema.sql`, `supabase/migrations/20260504000300_ai_assistant_sessions.sql`
- **Seed and catalog growth**: supplements_catalog와 ingredient_aliases는 seed, DSLD enrichment, KR/JP/CN alias batch, OCR corrections로 커진다.
  - Evidence: `supabase/seed/`, `docs/product/portfolio-log.md`

## OCR / Normalization

- **Gemini 2.5 Flash as OCR VLM**: multilingual supplement label layout을 Vision+regex보다 잘 처리하기 위해 Stage 1 primary extractor로 사용한다. Vision fallback은 유지한다.
  - Evidence: `backend-api/app/services/gemini_extractor.py`, `backend-api/app/services/ocr_service.py`
- **DB-backed matcher**: fixture-only matching에서 live `supplements_catalog` + `ingredient_aliases` lookup으로 전환했다.
  - Evidence: `backend-api/app/services/normalization.py`, `backend-api/tests/test_normalization.py`
- **Fuzzy matching threshold**: 0.60에서 0.88로 올려 false positive를 줄였다. health-adjacent classification에서는 recall보다 잘못된 canonical assignment를 줄이는 것이 중요하다.
  - Evidence: `backend-api/app/services/normalization.py`
- **OCR corpus harness**: real label cases가 들어오면 precision/recall을 강제할 수 있는 manifest/test 구조를 먼저 만들었다.
  - Evidence: `backend-api/tests/fixtures/ocr_corpus/`, `backend-api/tests/test_ocr_corpus_regression.py`

## AI / Evidence

- **Groq + Llama 3.3 70B for assistant generation**: Gemini free-tier 20 RPD quota 문제를 피하고 assistant text generation latency/capacity를 확보하기 위해 전환했다. OCR은 Gemini에 유지했다.
  - Evidence: `backend-api/app/services/ai_service.py`, `backend-api/app/config.py`, `backend-api/requirements.txt`
- **Curated Evidence Library**: AI assistant는 review_status가 관리되는 evidence card만 받아 설명한다.
  - Evidence: `backend-api/app/services/evidence_service.py`, `docs/product/evidence-library.md`
- **AI assistant sessions audit**: request context hash, model version, response JSON, cited evidence card ids를 저장해 AI output을 추적 가능하게 했다.
  - Evidence: `supabase/migrations/20260504000300_ai_assistant_sessions.sql`, `backend-api/tests/test_ai_service_recovery.py`

## Harness

- **Multi-tool harness**: Claude Code, OpenAI Codex, Gemini CLI가 `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/state/*`, `.claude/agents/*`, `docs/product/harness-multi-tool.md`를 공유한다.
  - Evidence: `docs/product/harness-multi-tool.md`, `.gemini/agents/README.md`, `.codex/skills/`
- **Contributor principles**: think before coding, simplicity first, surgical changes, goal-driven execution을 공통 원칙으로 둔다.
  - Evidence: `docs/contributor-principles.md`
- **Portfolio Curator**: `docs/harness/portfolio-curator.md`와 `docs/portfolio/*`가 개발 근거를 포트폴리오 소재로 누적한다.
  - Evidence: `docs/harness/portfolio-curator.md`, `.claude/agents/portfolio-curator.md`

## Operations / Verification

- **Cloudflared quick tunnel**: ngrok-free 도메인이 KR network에서 막히는 문제를 해결하기 위해 dev tunnel을 cloudflared로 전환했다.
  - Evidence: `backend-api/start.bat`, `nutriSenseApp/.env.local`
- **Dependency/security scan**: backend `pip-audit`, mobile `npm audit --audit-level=high`를 release readiness gate로 사용했다.
  - Evidence: `docs/product/security-scan-2026-05-03.md`, `backend-api/requirements.txt`
- **Live persona e2e**: recovery analyzer와 AI assistant는 synthetic wearable history와 temp users를 통해 cold/fresh/divergent/legacy stack-only cases를 검증했다.
  - Evidence: `docs/product/portfolio-log.md`

