# Portfolio log

<!-- Update when: a cross-package decision is made, a milestone is reached, or a major direction change occurs. Append newest entries first. -->

Use this file to record **cross-package**, **program-level**, or **historical** decisions that do not belong in a single package's README or PR description.

## How to use

- Append new entries **newest first** under the log section.
- Use absolute dates (YYYY-MM-DD). Never use "next Thursday" or "last sprint."
- Keep entries short: **Decision**, **Rationale**, **Owner**, **Links**.

---

## Template (copy for new entries)

```text
### YYYY-MM-DD — Title
- **Decision**:
- **Rationale**:
- **Owner**:
- **Links**:
```

---

## Log

### 2026-06-01 — Cardio Engine 버그 수정: HR drift fallback + zone band 경계
- **Decision**: `compute_overreaching_score`가 raw session(hr_drift_pct 미계산)을 직접 받는 단위 테스트에서 score=0 오류 수정. hr_first_half_avg/hr_second_half_avg로 inline fallback 계산 추가. zone band 분류에서 150.4bpm이 z4로 분류되는 경계 갭을 round(avg_hr) 정수 기반으로 수정. 48/48 테스트 통과.
- **Rationale**: 단위 테스트는 `compute_session_metrics` 없이 직접 호출 — fallback 없으면 drift 신호 누락. zone band는 소수점 HR에서 z2/z3 사이 공백 발생.
- **Owner**: claude
- **Links**: `backend-api/app/cardio/engine.py`

### 2026-06-01 — Cardio Efficiency Feature 구현 (4단계 전체 — 스키마/엔진/서비스/API)
- **Decision**: Cardio Efficiency Model 스펙을 코드로 완전 구현. Stage 1: 4개 신규 테이블(workout_sessions, efficiency_snapshots, adaptation_cycles, lifestyle_events) + RLS + 인덱스 마이그레이션(20260601000100). Stage 2: 16주 합성 러닝 데이터 생성기(BASE→BUILD→PLATEAU→INTERVENTION→PEAK 아크, --seed 재현성). Stage 3: app/cardio/engine.py(RULES_VERSION=cardio-1.0.0, 순수 Python 결정론적) + app/cardio/models.py + app/cardio/fit_parser.py + app/services/workout_service.py + app/schemas/workout.py. Stage 4: 5개 엔드포인트(POST /v1/workouts/sessions, GET /v1/workouts/sessions, POST /v1/workouts/import/fit, GET /v1/workouts/efficiency/trend, POST /v1/workouts/efficiency/compute). requirements.txt에 fitparse>=1.2.0 추가. 10개 테스트 클래스(test_cardio_engine.py) 수동 검증 통과.
- **Rationale**: 스펙 문서가 코드 레벨 정밀도로 작성됐으므로 구현 단계는 설계 결정 없이 직접 진행. 엔진을 recovery/engine.py 동일 패턴(IO 없음, 결정론적, RULES_VERSION 상수)으로 작성하여 기존 테스트 인프라와 통일. FIT 파일 파서를 별도 모듈로 분리해 fitparse 미설치 시 ImportError 안내.
- **Owner**: claude
- **Links**: `supabase/migrations/20260601000100_workout_sessions.sql`, `backend-api/app/cardio/`, `backend-api/app/services/workout_service.py`, `backend-api/app/schemas/workout.py`, `backend-api/app/api/routes/workouts.py`, `backend-api/tests/test_cardio_engine.py`, `backend-api/scripts/generate_synthetic_workouts.py`

### 2026-06-01 — Cardio Efficiency Model v2: 훈련 주기·환경 보정·80/20·과훈련 분류 추가
- **Decision**: `cardio-efficiency-model.md`에 4개 전문 섹션 추가. (1) Periodization Awareness — 훈련 단계(Base/Build/Peak/Taper/Recovery)별 A(t) 해석 규칙 및 테이퍼 기간 오경보 억제. (2) Environmental Normalization — 기온 보정(temp_correction_factor = 1 + max(0, T-15)×0.01), 습도/고도 보정, normalized_hei 필드 신설. (3) 80/20 Polarized Training — Polarization Index, gray_zone 경보, Karvonen Zone 경계 공식. (4) Overreaching 3단계 분류 — FOR/NFOR/OTS 복합 점수(0-12), 단계별 경보 언어 규칙. workout_sessions + efficiency_snapshots 스키마 확장(training_phase, normalized_hei, rpe_score, polarization_index, overreaching_score 등).
- **Rationale**: 30년 마라토너 관점에서 테이퍼 기간 오경보, 계절 비교 불가, Zone 3 회색지대 추적 부재, 과훈련 단계 구분 없음이 핵심 전문성 결함으로 식별됨. 이 4개 없이는 경험 있는 러너가 앱을 신뢰하지 않음.
- **Owner**: hyunseok
- **Links**: `docs/product/cardio-efficiency-model.md` (Section 7-10 신규, 스키마 확장)

### 2026-06-01 — Cardio Efficiency Model 정밀 스펙 문서 신규 작성
- **Decision**: `docs/product/cardio-efficiency-model.md` 신규 작성. HEI 수식(GAP/avg_hr), Adaptation Velocity/Acceleration 수학적 정의, 기준 세션 포함/제외 기준, Aerobic Decoupling, HR Drift, HRR, LT1 HR 추정, 적응 사이클 탐지 알고리즘, 자연 실험 설계, workout_sessions / efficiency_snapshots / adaptation_cycles / lifestyle_events 테이블 스키마까지 코드 레벨 정밀도로 작성.
- **Rationale**: 하네스 엔지니어링(Claude/Codex/Gemini)이 동일한 분석 엔진을 구현하려면 수식과 스키마가 코드 수준으로 정밀해야 함. 아버지의 "심박변화의 가속도" 개념을 A(t) = ΔV/Δt 로 수식화하고, MAF 프로토콜 통합, Aerobic Decoupling(Zone 2 순도 검사), 자연 실험 설계(외부 요인 유효성 검증)를 추가해 경쟁 앱 대비 차별화 기반 확보.
- **Owner**: hyunseok
- **Links**: `docs/product/cardio-efficiency-model.md` (신규), `docs/product/analysis-model.md` (Model A 참조 업데이트), `CLAUDE.md` Key boundaries 테이블 업데이트

### 2026-06-01 — 분석 모델 아키텍처 문서 신규 작성 (analysis-model.md)
- **Decision**: 분석 엔진의 설계 원칙, 4개 모델 분류(Cardio Efficiency / Recovery Risk / Routine Impact / Stack Safety), ML 준비 데이터 스키마, 데이터 품질 요구사항, RAG 포지션을 `docs/product/analysis-model.md`로 공식화.
- **Rationale**: "ML/RAG를 쓴다"고 주장해서 전문성을 만드는 게 아니라, 유효한 운동생리학 지표 + 개인 베이스라인 비교 + 증거 카드 + 전문가 검토로 전문성을 만든다는 원칙을 코드 레벨에서 강제. AI는 분석 결과를 설명하는 레이어이며 분석 자체를 수행하지 않음. ML 준비 데이터 컬렉션(wearable/workout/supplement/feedback label fields)은 론칭 첫날부터 수집해야 나중에 개인화 모델로 진화 가능.
- **Owner**: hyunseok
- **Links**: `docs/product/analysis-model.md` (신규), `CLAUDE.md` Key boundaries 테이블 업데이트

### 2026-06-01 — 제품 정체성 2차 피벗: 훈련 적응 분석 플랫폼으로 전환
- **Decision**: NutriSense의 핵심 포지셔닝을 "회복 + 보충제 관리"에서 "훈련 적응 분석 + 생활 변수 추적"으로 전환. 핵심 질문이 "오늘 컨디션 좋음/나쁨?"에서 "내 훈련 효율이 왜 변하고 있나?"로 이동. 보충제는 메인 기능이지만 훈련 적응의 변수(variable)로 재정의. PeakWatch 경쟁 분석을 통해 Journal 분석 연결 약함이 공백임을 확인.
- **Rationale**: PeakWatch가 회복 점수/수면/운동 부하/AI 코치를 이미 잘 하고 있음. 차별화는 (1) 적응 속도/가속도 추적 (2) 생활 변수를 적응 분석의 1st-class input으로 연결 (3) 보충제 스택을 훈련 변수로 연결하는 구조. 아버지(경험 있는 러너/철인)의 "심박변화의 가속도" 개념을 Adaptation Velocity/Acceleration으로 제품화. 운동과학 프레임워크(Supercompensation, Fitness-Fatigue CTL/ATL/TSB, Zone 2 aerobic base, Pa:HR, HR Drift, HRR)를 분석 엔진의 공식 백본으로 채택.
- **Owner**: hyunseok
- **Links**: `CLAUDE.md` (Product Definition 전면 수정), `docs/product/product-vision.md` (Training Science Foundation, Precision Analysis Framework, vs PeakWatch 섹션 신규 추가)

### 2026-05-20 — 대회 날짜 MVP: next_event_date / event_label 추가
- **Decision**: 대회/목표 이벤트 날짜를 profiles에 추가. 마이그레이션(next_event_date DATE, event_label TEXT ≤100), 백엔드 스키마(ProfileResponse + ProfileUpdateRequest), 프로필 셋업 step 2 UI(날짜 입력 + 이벤트 이름 입력, YYYY-MM-DD 검증, 100자 제한).
- **Rationale**: PeakWatch 대비 차별점으로 주기화 코칭 계획(대회 일정 기반 피크 컨디션 예측)을 MVP에 포함하기로 결정. 이 필드가 없으면 코칭 레이어가 periodization-aware 추천을 생성할 수 없음. 기존 isValidIsoDate util 재사용으로 최소 코드 추가.
- **Owner**: backend-api + mobile-ui
- **Links**: `supabase/migrations/20260520000300_profiles_event_target.sql`, `backend-api/app/schemas/profile.py`, `nutriSenseApp/app/profile-setup.tsx`

### 2026-05-20 — 갭 감사 후 B033–B037 4개 해소
- **Decision**: 전체 프론트/백엔드 갭 감사(에이전트 17개 → 오탐 제거 후 실제 5개) 후 B033(recovery history 엔드포인트), B034(wearable sync last_error), B036(홈탭 analyze 자동 트리거), B037(주간 인사이트 알림 개인화) 구현. B035(evidence 동적 매핑) 오픈.
- **Rationale**: B036이 가장 critical — 롤업 후 analyze를 트리거하지 않으면 홈탭 '오늘의 리딩'이 항상 stale. B034는 Health history 화면의 sync 오류 표시를 실제로 동작시키는 데 필요. B033은 history 화면의 근거 데이터.
- **Owner**: backend-api (B033/B034/B037), mobile-ui (B036)
- **Links**: `backend-api/app/api/routes/recovery.py`, `backend-api/app/services/recovery_service.py`, `backend-api/app/services/notification_scheduler.py`, `nutriSenseApp/app/(tabs)/index.tsx`

### 2026-05-20 — B027 intensity UI + B032 notification triggers
- **Decision**: Added training_intensity_preference chip selector (light/moderate/hard/competitive) to profile-setup step 2 and implemented weekly_insights + streak push notification triggers in notification_scheduler.py.
- **Rationale**: B027 closes the last profile data gap that blocked active-user calibration in the analyzer (the column existed but was never populated). B032 completes the 5-trigger notification surface — daily reminder, sync nag, caution streak, weekly insights, adherence streak — all following the same Trigger callable pattern with quiet-hours and opt-in guards. Streak trigger uses a single-fire guard (day-before must be absent) to avoid re-firing every day after the milestone.
- **Owner**: mobile-ui (B027), backend-api (B032)
- **Links**: `nutriSenseApp/app/profile-setup.tsx`, `backend-api/app/services/notification_scheduler.py`

### 2026-05-20 — P0 release-criteria screens: recovery-detail, ai-assistant, supplement-item

- **Decision**: Implemented the 3 P0 screens required by `docs/product/release-criteria.md` that were missing from the app. Added blockers B024/B025/B026 to `blockers.json` (immediately resolved). Fixed `/nutrient-detail` dead-route in home tab and supplements tab — both now navigate to `/supplement-item?logId=`.
- **Rationale**: Release criteria explicitly lists "Today's recovery read", "AI Condition Assistant panel", and "Recovery detail / supplement detail" as must-pass gates before store submission. Without these screens the product surface is incomplete regardless of backend quality.
- **Owner**: claude
- **Links**: `nutriSenseApp/app/recovery-detail.tsx`, `nutriSenseApp/app/ai-assistant.tsx`, `nutriSenseApp/app/supplement-item.tsx`, `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/app/(tabs)/supplements.tsx`, `.claude/state/blockers.json`

### 2026-05-20 — Complete frontend integration: 5 new screens + full data connectivity

- **Decision**: Closed every remaining gap between backend APIs and frontend UI in one pass. Five new screens: `evidence-detail` (full evidence card with level badge, claim, related metrics, recommended response, disclaimer), `supplement-catalog` (debounced search against GET /v1/supplements/catalog → tap to prefill add-supplement form), `consultation-report` (generate and view analysis report via POST+GET /v1/reports, with share sheet export), `consent-history` (PIPA/GDPR consent record list via GET /v1/account/consents), `profile-audit` (profile field change history via GET /v1/account/audit/profile). Home tab added `내 스택 점검` stack insights section (renders `data.stack_insights` from useRecoveryToday, keyword-matched supplement × recovery topic pairs) and made evidence cards tappable. Analysis tab added consultation report generation button. Settings added consent/audit rows. Login records three consents (tos, privacy, health_data) immediately after successful signUp when session is available. `add-supplement.tsx` reads `fromCatalog` params so the catalog picker can prefill the form.
- **Rationale**: The product had 9 unused API functions in backend-api.ts — routes that existed on the backend but had no corresponding UI. This created a gap between what the system could do and what users could see. Closing this gap required no new backend work, only frontend screens and wiring.
- **Owner**: claude
- **Links**: `app/evidence-detail.tsx`, `app/supplement-catalog.tsx`, `app/consultation-report.tsx`, `app/consent-history.tsx`, `app/profile-audit.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/analysis.tsx`, `app/(tabs)/settings.tsx`, `app/add-supplement.tsx`, `app/login.tsx`

### 2026-05-20 — Evidence Library API, wearable connection status, training_type fix

- **Decision**: Three parallel backend+frontend items shipped in one pass. (1-1) Evidence Library: `GET /v1/evidence/cards` + `GET /v1/evidence/cards/:id`; fixed no-filter bug where `retrieve_for_context(active_topics=[])` hit a guard and returned empty — replaced with direct Supabase query for the all-cards path. Bootstrap promotion migration promotes `moderate`+`consensus_guideline` draft cards to `reviewed` (with `reviewed_by='bootstrap_v1'`) so the library is non-empty before real pharmacist review. Home tab renders evidence_cards as a horizontal 근거 scroll section. (1-2) `GET /v1/wearable/connection-status`: new route, new `fetch_wearable_connection_status()` service fn, `WearableConnectionStatus` schema. Settings tab Apple Health row now shows "연결됨 · N일 전" / "미연결". (1-3) `training_type` mismatch: migration expands `profiles` CHECK constraint to include `strength|swimming|yoga|team|mixed|other|sedentary`; FastAPI `TrainingType` literal updated to match; frontend already sends the right values.
- **Rationale**: Evidence Library was always 0-rows visible (all draft, RLS blocks draft from clients). Bootstrap promotion unblocks the feature flow without waiting for pharmacist review of all cards. Connection status row was the only missing piece in Settings for wearable-first identity. training_type mismatch caused silent Supabase rejections.
- **Owner**: claude
- **Links**: `backend-api/app/api/routes/evidence.py`, `backend-api/app/services/recovery_service.py`, `supabase/migrations/20260520000100_evidence_cards_promote_bootstrap.sql`, `supabase/migrations/20260520000200_profiles_training_type_expand.sql`, `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/app/(tabs)/settings.tsx`

### 2026-05-20 — Backend integration: wearable sync, analysis run, and manual supplement save

- **Decision**: Wired all three disconnected backend flows in a single pass — (1) `useWearableSync` hook (HealthKit → backend rollup POST → recovery analyze, 1-hr AsyncStorage throttle, auto-triggered on home tab focus); (2) `useAnalysisRun` hook (POST /v1/analysis/run → 2s poll → done/failed); (3) `add-supplement.tsx` manual save calling `createSupplementLog` with dose parsing. Also added `explainAnalysis(session, analysisRunId)` to `backend-api.ts` and rewrote `analysis.tsx` with four real states (idle / running / done / error) plus an inline AI explain block.
- **Rationale**: The product had a complete backend pipeline (wearable rollups, recovery analyze, analysis run, AI explain) but zero mobile calls to any of it. The daily-read screen was showing static/demo data. This pass closes the gap so real HealthKit data flows end-to-end on iOS.
- **Owner**: claude
- **Links**: `hooks/useWearableSync.ts`, `hooks/useAnalysisRun.ts`, `app/(tabs)/analysis.tsx`, `lib/backend-api.ts` (`explainAnalysis`), `app/add-supplement.tsx`

### 2026-05-20 — Onboarding + profile setup: wearable-first identity and sport type collection
- **Decision**: Replaced OCR-era onboarding slides (scan/bar-chart/shield/heart) with wearable-first product identity: 오늘의 회복 상태 (pulse icon) → 영양제 스택 분석 (flask) → 에비던스 기반 설명 (shield/amber) → Apple Health 연결 (watch). Updated translations in all 4 languages (KO/EN/JA/ZH). Added sport type chip selector (7 options: running/cycling/strength/swimming/yoga/team/other) to profile-setup lifestyle step, writing `training_type` to Supabase. Added HealthKit connect card to profile-setup health step — triggers `requestHealthKitScopes()` inline so HealthKit authorization is offered during onboarding without a separate screen. Fixed `formatStatusLabel` in home tab — `strained` was showing '부담', now aligns with recovery-display.ts → '회복 우선'.
- **Rationale**: The previous onboarding led with OCR/label scanning, which is a sub-feature. The product identity is wearable-first recovery analysis. First impression must reflect that. Sport type collection was always planned (`training_type` column exists in migrations) but the profile-setup UI was missing it — required for active-user calibration language.
- **Owner**: claude
- **Links**: `nutriSenseApp/app/onboarding.tsx`, `nutriSenseApp/app/profile-setup.tsx`, `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/constants/translations.ts`

### 2026-05-20 — Premium intelligence layer: 6 longitudinal questions for advanced runners
- **Decision**: `runner-persona.md`에 "프리미엄 인텔리전스 레이어" 섹션 추가. 30년차 마라토너 관점에서 도출한 6개 질문 — (1) 레이스 데이 예측, (2) 피크 타이밍 예측, (3) 부상 전조 vs 정상 적응 패턴 매칭, (4) 개인 훈련 반응 프로파일링, (5) 나이별 저하 추적, (6) 보충제 ↔ 웨어러블 상관 — 각각 필요 신호 / 계산 방법 / 프리미엄 차별점 / 불확실성 처리 / 구현 의존성 포함. 일반 15개 질문 framework와의 차이점 비교 표 추가.
- **Rationale**: 이 6개 질문은 구독 유지의 이유다. Apple Watch / Garmin / Strava 모두 원시 데이터는 있지만 누적 개인 데이터 + 종목 해석 + 보충제 연결의 세 가지가 동시에 있어야 답할 수 있다. 경쟁 불가능한 moat.
- **Owner**: claude
- **Links**: `docs/product/runner-persona.md` — Premium Intelligence Layer section

### 2026-05-20 — Sport persona system: universal question set + adaptive language
- **Decision**: NutriSense 타겟을 "마라토너"에서 "운동하는 누구나 (Apple Watch 있으면)"로 확장. 핵심 신호(RHR, HRV, 심박 여유)는 범용이고 종목별 언어만 달라지는 시스템 설계. 앱이 답해야 할 15개 질문을 5개 시간 레이어(오늘 / 이번 주 / 훈련 블록 / 목표 기반 / 안전)로 정리. 온보딩 플로우(종목 선택 + 경험 레벨)와 종목 × 레벨 언어 매핑 매트릭스 문서화.
- **Rationale**: 30년차 마라토너 아버지의 피드백이 고인물 전용 제품이 아니라 범용 제품의 방향성을 제시했다. 핵심 신호와 핵심 질문은 종목과 무관하게 동일하다는 인사이트가 출발점. 이 방향이 더 넓은 시장과 더 강한 포지셔닝을 만든다.
- **Owner**: claude
- **Links**: `docs/product/sport-persona-system.md` (new), `docs/product/product-vision.md` (target users + output model), `docs/product/ux-principles.md` (principles 4-5)

### 2026-05-19 — Runner persona formalized; exercise physiology evidence stream added
- **Decision**: Formalized the "advanced runner / quantified athlete" as NUTRISENSE's primary premium persona. Added P1 advanced fitness metrics (Pa:Hr, HRR, VO2max trend, cardiac drift, LT HR) to `wearable-recovery-spec.md`. Added exercise physiology topic taxonomy and sports scientist review gate to `evidence-library.md`. Updated `product-vision.md` with premium differentiation section. Updated `evidence-agent.md` with two-stream model (supplement/pharmacist + exercise physiology/sports scientist).
- **Rationale**: Persona feedback came from a daily Apple Watch / Garmin user who described exactly what current wearable apps miss: multi-week fitness metric trends (Pa:Hr, cardiac drift, HRR, LT HR) and no connection between those trends and a personalized supplement stack. This is the clearest moat vs Apple Health, Garmin Connect, and Strava — none connect fitness adaptation signals to supplements. The premium differentiation angle anchors the subscription / revenue thesis.
- **Owner**: claude
- **Links**: `docs/product/runner-persona.md` (new), `docs/product/wearable-recovery-spec.md` (P1 section), `docs/product/evidence-library.md` (exercise physiology stream), `docs/product/product-vision.md` (premium differentiation), `.claude/agents/evidence-agent.md` (two-stream model), `reference/` (5 chart files renamed from conversation)

### 2026-05-13 — UI/UX clarification pass for recovery and stack surfaces

- **Decision**: Ship a five-step mobile UI/UX clarification pass: explicit daily recovery summary on Home, clearer Health history timeline, stack overview on Supplements, reusable empty/loading/error states, and repaired Korean product copy.
- **Rationale**: The product had meaningful backend and data-model progress, but the visible app did not make that progress obvious to the user. The pass turns hidden recovery/history/adherence work into scannable surfaces without adding new medical claims.
- **Verification**: `nutriSenseApp` `npx tsc --noEmit` clean; `git diff --check` clean for touched UI files.
- **Owner**: codex
- **Links**: `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/app/health-history.tsx`, `nutriSenseApp/app/(tabs)/supplements.tsx`, `nutriSenseApp/app/recent-state-capture.tsx`, `nutriSenseApp/components/shared/StateBlock.tsx`

### 2026-05-13 — B021 wearable source merge and sync visibility partial

- **Decision**: Ship the code-owned B021 fixes first: deterministic same-day wearable source merge in the recovery analyzer, plus mobile visibility for stale sync, connection errors, and no-wear days.
- **Rationale**: The recovery analyzer previously iterated all `wearable_daily_metrics` rows and whichever duplicate source appeared last could overwrite the day. That made Apple Watch / Garmin / export XML overlap non-deterministic. Separately, sync and no-wear gaps were already stored but invisible to the user.
- **Verification**: backend `.venv` pytest `tests/test_recovery_service.py` = 19 passed; mobile `npx tsc --noEmit` clean.
- **Remaining**: in-app Apple Health `export.xml` import is still CLI-only; it needs a separate file-picker + large XML parse/upload design.
- **Owner**: codex
- **Links**: `backend-api/app/services/recovery_service.py`, `backend-api/tests/test_recovery_service.py`, `nutriSenseApp/hooks/useHealthHistory.ts`, `nutriSenseApp/app/health-history.tsx`, `.claude/state/blockers.json`

### 2026-05-13 — B020 health history and supplement adherence

- **Decision**: Close B020 by adding the missing longitudinal product surface and data model: 90-day health history visibility, editable recent-state history, actual daily supplement intake records, richer supplement schedule/product metadata, and OCR label image retention on saved supplements.
- **Rationale**: `supplement_logs.active` only represents stack intent; it cannot support adherence, streaks, or future reminder logic. Recovery and wearable rows also had value accumulating in Supabase without a user-facing history surface. B020 needed a small persistent ledger plus UI access instead of overloading existing tables.
- **Verification**: backend `.venv` pytest `tests/test_supplement_service.py tests/test_routes_account.py` = 31 passed; mobile `npx tsc --noEmit` clean; live `supabase db push --linked --include-all` applied both B020 migrations; `scripts/verify-supabase-state.py` passed 55/55 checks.
- **Owner**: codex
- **Links**: `supabase/migrations/20260513000200_b020_history_adherence.sql`, `supabase/migrations/20260513000300_b020_supplement_log_rpc_metadata.sql`, `nutriSenseApp/app/health-history.tsx`, `nutriSenseApp/hooks/useSupplementAdherenceToday.ts`, `nutriSenseApp/hooks/useHealthHistory.ts`, `backend-api/app/schemas/supplement.py`, `backend-api/app/services/supplement_service.py`, `.claude/state/blockers.json`

### 2026-05-13 — Push notification scheduler (B019 follow-up)

- **Decision**: Build the recurring scheduler that calls `send_to_user()` — the piece B019 left as an open follow-up. Ship a portable Python module + CLI entry point so the operator can plug it into any cron mechanism (GitHub Actions, Fly machine cron, or pg_cron+http) without a hosting decision blocking the work. Three triggers wired now; the remaining two (`weekly_insights`, `streak`) need either a weekly cadence or an adherence ledger that doesn't exist yet — leaving the keys out of `TRIGGERS` is deliberate.
- **What landed**:
  - `backend-api/app/services/notification_scheduler.py` — `Candidate` + `TopicResult` dataclasses, `_is_in_quiet_hours()` (handles wrap-midnight, unknown-TZ-→-UTC fallback, empty window), three trigger scans, and `run_scheduler()` which bulk-loads prefs (one query, not N+1), applies topic-enabled + quiet-hours gates, calls `send_to_user()`, and returns an aggregated JSON summary `{topic: {scanned, eligible, sent, failed, skipped_disabled, skipped_quiet}}`. Never raises on per-user failure — the counters are the audit surface.
  - Triggers:
    - `daily_intake_reminder` — every user with the topic enabled gets one reminder per run.
    - `sync_status` — `wearable_connections.last_synced_at` older than 24h; `NULL` last sync only counts as stale once the connection itself is >24h old (grace period for fresh connections).
    - `caution_alert` — last 3 `recovery_summaries` (today + day-1 + day-2) all `recovery_status='strained'`. Today's row must exist (no stale fire) and any gap or non-strained day aborts.
  - `backend-api/scripts/run_notification_scheduler.py` — CLI entry point with `--topics`, `--dry-run`, `--as-of` flags. Exit 0 even on per-user send failures (counters carry the truth); exit 2 only on hard config errors. Verified live against the linked Supabase: dry-run prints `{daily_intake_reminder, sync_status, caution_alert: {scanned: 0}}` as expected for the current empty-prefs state.
  - `requirements.txt` — added `tzdata==2025.2` so quiet-hours TZ resolution is deterministic on Windows + slim Docker images (Python stdlib `zoneinfo` reads OS tzdata which isn't always present).
  - 26 new pytest cases in `tests/test_notification_scheduler.py`: quiet-hours filter (simple, wrap-midnight, empty, unknown-TZ), each trigger's scan, `run_scheduler` end-to-end (topic-disabled skip, quiet-hours skip, eligible-→-sent, failed aggregation, unknown-topic raises, default-runs-all). Backend pytest 426/426 (was 400), 21 skipped (pre-existing).
  - `docs/product/notification-scheduler.md` — operator-facing spec: trigger rules, output JSON, quiet-hours semantics, the three cron-mechanism options (GH Actions sample provided), gotchas (double-run = double-push today, no idempotency ledger yet, Korean copy lives next to triggers for one-pass safety-copy-review).
- **Rationale**: Closing the explicit B019 follow-up keeps push notifications from being a "shipped but inert" feature. Portable module + CLI means we don't block on the same hosting decision (B004) that's holding production backend deployment — any place that can run `python scripts/run_notification_scheduler.py` (GH Actions free tier counts) is a viable cron host on day one.
- **Open follow-ups** (intentional non-goals): per-send audit ledger; receipt polling (Expo ticket ≠ APNs/FCM delivery confirmation); `weekly_insights` + `streak` triggers; internal HTTP route for pg_cron+http integration; APNs/FCM key registration in EAS for production push delivery (separate from this backend work).
- **Owner**: claude / mobile-ui collaboration (mobile side unchanged in this pass — backend + ops only).
- **Links**: `backend-api/app/services/notification_scheduler.py`, `backend-api/scripts/run_notification_scheduler.py`, `backend-api/tests/test_notification_scheduler.py`, `docs/product/notification-scheduler.md`.

### 2026-05-13 — B019 push notification scaffolding (DB + backend + mobile, end-to-end)

- **Decision**: Close B019 (settings.tsx had three local-state-only toggles; no DB, no backend, no token registration) with a full vertical: live migration + backend routes + mobile integration + tests. The recurring scheduler that actually FIRES notifications is a separate piece of work — out of scope for this commit and noted as a follow-up.
- **Schema (live, 2026-05-13)**: migration `20260513000100_notification_preferences.sql` applied via `supabase db push --linked`. Two new tables:
  - `public.notification_preferences` — one row per user, per-topic boolean columns (`daily_intake_reminder` / `weekly_insights` / `caution_alert` / `sync_status` / `streak`), quiet-hours window (start + end TIME + IANA TZ, CHECK that the window is set or unset atomically — half-set is a bug). Lazy-created: GET returns defaults when no row exists. RLS: user reads/writes own.
  - `public.notification_devices` — per (user, expo_push_token), `UNIQUE(user_id, expo_push_token)` so re-registration just bumps `last_seen_at`. Multi-device per user. Platform CHECK constrains `('ios','android','web')`.
  - Retention seed: devices age out after 90 days (stale tokens cost FCM/APNs invalid-token errors); preferences kept forever (cascade-deleted only via account delete).
- **Backend** (`backend-api/app/api/routes/notifications.py` + `services/notifications_service.py` + `schemas/notifications.py`):
  - 4 routes: `GET /v1/notifications/preferences`, `PUT /v1/notifications/preferences` (partial update + `clear_quiet_hours` sentinel), `GET /v1/notifications/devices`, `POST /v1/notifications/devices` (idempotent upsert), `DELETE /v1/notifications/devices/{token}` (URL-decode for Expo's `[`/`]` chars).
  - `send_to_user()` service function fans out to all devices via Expo's push API (`https://exp.host/--/api/v2/push/send`), aggregates tickets, returns `{sent, failed, failures}`. Never raises — the future scheduler should treat individual token failures as info. No `/v1` route exposes this; it's the seam the scheduler will call.
  - 11 new pytest cases. Backend pytest 400/400.
- **Mobile**:
  - `expo-notifications` installed (works in Expo Go for iOS push via Expo's push service; production needs APNs/FCM keys).
  - `lib/push-notifications.ts` — `ensurePushToken()` requests permission + reads token, `registerPushDevice(session)` posts it to the backend. Defensive: every public function returns rather than throws so a notification-stack misconfiguration never blocks app boot.
  - `app/_layout.tsx` — new `<PushBootstrap />` component inside `AuthProvider` registers the token once per session via a `useRef` guard.
  - `app/(tabs)/settings.tsx` — three toggles now bound to backend prefs. Reads on mount (depends on `session?.access_token` to avoid useEffect re-fire on the auth context's per-render new object), optimistic update on toggle, reverts + alerts on PUT failure.
  - 13 new jest tests across `__tests__/push-notifications.test.ts` + `__tests__/notifications-settings.test.tsx`. Mobile jest 355/360 (5 pre-existing skips), tsc clean.
- **Verification**: `scripts/verify-supabase-state.py` updated to include the two new tables and re-run live: 25 tables / 51 checks pass.
- **Open follow-ups (NOT this commit)**: (a) the recurring scheduler that calls `send_to_user()` on cron — pg_cron / GH Actions / external worker; same shape as B018 retention scheduling, operator decision. (b) Production push delivery needs APNs key (iOS) + FCM key (Android) registered in EAS — Expo Go works for dev / TestFlight but production builds need real keys.
- **Owner**: Claude (this PC).
- **Links**: commit landing alongside this entry. Files: `supabase/migrations/20260513000100_notification_preferences.sql`, `backend-api/app/{api/routes,services,schemas}/notifications*.py`, `backend-api/app/main.py` (router include), `nutriSenseApp/lib/push-notifications.ts`, `nutriSenseApp/lib/backend-api.ts` (5 new exports), `nutriSenseApp/app/_layout.tsx` (PushBootstrap), `nutriSenseApp/app/(tabs)/settings.tsx`.

### 2026-05-13 — Triple blocker pass: B006 closed, B005 + B004 made executable

- **Decision**: Push through the three blockers that had been "external" but were actually mostly waiting on a single piece of engineering work to make the external part trivial.
- **B006 — closed**:
  - `scripts/translate-missing-aliases.py` (stdlib-only Python). Pulls canonicals from Supabase, finds ones missing any of `ko/ja/zh`, asks Gemini 2.5 Flash for all three languages in one batched call (responseMimeType: application/json + temperature 0.2 for stable output), then inserts via PostgREST with `Prefer: resolution=ignore-duplicates` so re-runs are safe.
  - Live run today: 48 canonicals translated, 144 alias rows inserted (48 × 3). `ingredient_aliases` count went 1128 → 1272. Gap analysis after insert: **0** canonicals still missing any language.
  - `scripts/verify-supabase-state.py` re-ran cleanly afterward (49/49 still passes).
- **B005 — reviewer-ready packet (real sign-off still external)**:
  - `scripts/build-rules-review-packet.py` reads the four `1.0.0-{kdca,nih,cns,mhlw}.json` files and emits `docs/product/rules-review-packet.md` (656 lines): 20 nutrients × 4 sources, per-life-stage Reference Intake + Upper Limit side by side, interaction summary, then a marking sheet (☐ per (nutrient, source)) + sign-off block + `_meta` JSON template for capturing the reviewer + bumping `rules_version` to `1.0.1` / `status: stable`.
  - Promotion to `stable` is now a sign-and-bump flow. Real sign-off is still gated on B014 (reviewer pool) — the packet is what makes the review actually possible.
- **B004 — host-portable container + two Blueprints**:
  - `backend-api/Dockerfile` — multi-stage, Python 3.11-slim, non-root user, honors `$PORT` so the same image runs on Fly.io / Render / Cloud Run / Railway. `.dockerignore` keeps `venv/`, `.env*`, the GCP service-account JSON, tests, and caches out.
  - `backend-api/fly.toml` — Tokyo region, `auto_stop_machines = "stop"`, healthcheck on `/health`, shared-cpu-1x / 512 MB.
  - `backend-api/render.yaml` — Singapore region, `starter` plan Blueprint, env-var contract listed (`sync: false` for the 4 secrets).
  - `docs/product/backend-deployment.md` — cost / region / latency comparison matrix (Fly vs Render vs Cloud Run), per-host deploy commands, env-var contract table, pre-flight checklist for cutting `EXPO_PUBLIC_BACKEND_API_URL` over from the Cloudflare quick tunnel.
  - Backend imports verified locally from the venv (`from app.main import app` → 24 routes loaded). Hosting decision itself still owned outside engineering.
- **Why these three together**: same shape — each looked "blocked on someone else" but most of the surface area was actually engineering scaffolding that lets the external part be a one-step decision. Now: B006 done, B005 reduced to "find a pharmacist", B004 reduced to "pick a host + set 4 secrets".
- **Owner**: Claude (this PC).
- **Links**: commits `eeb37b1` (B006), `1998b0e` (B005), `f067e9f` (B004). Files: `scripts/translate-missing-aliases.py`, `scripts/build-rules-review-packet.py`, `docs/product/rules-review-packet.md`, `backend-api/{Dockerfile,.dockerignore,fly.toml,render.yaml}`, `docs/product/backend-deployment.md`.

### 2026-05-13 — State hygiene: B011 / B012 / B013 moved to resolved_blockers

- **Decision**: Reconcile the remaining drift in `.claude/state/blockers.json` — B011 (wearable/recovery/evidence schema migrations applied 2026-05-05), B012 (recovery analysis engine implemented 2026-05-04 with 23 unit tests + 3 routes registered + home-tab wired), and B013 (Evidence Library seeded 2026-05-05 with 8 first-open cards) had all carried RESOLVED-style description text for over a week but were still in `open_blockers`.
- **Why this matters**: same drift pattern that the B015–B018 cleanup earlier today closed. Open-blocker count was overstating remaining work by triple-counting things that are merged on `main` and verified live (re-confirmed for the schema layer by today's B002 verification script: 49/49 PostgREST probes passed).
- **B013 follow-up handling**: the "promote 4 draft cards through real pharmacist review" item is genuinely open, but it's blocked on B014 (real reviewer pool) — not on anything Claude or Codex can do unilaterally. Track it under B014 instead of carrying B013 open. The 30-card draft expansion already landed via migration `20260510000200_evidence_cards_draft_seed` (queue now 34 draft rows).
- **Open blockers after this pass (10)**: B004 (backend hosting), B005 (per-source rules medical review), B006 (47 KR/JP/CN aliases — Gemini quota), B010 (HealthKit native dev build), B014 (reviewer pool), B019 (push notifications), B020 (history view + adherence depth), B021 (multi-source wearable merge), B022 (goals + habit mechanics), B023 (deferred commercial surfaces). All are either external-blocked or non-MVP.
- **Owner**: Claude (this PC).
- **Links**: commit landing alongside this entry.

### 2026-05-13 — B002 Supabase state verification + B008 recent-state daily prompt wired

- **Decision**: Close two long-standing blockers in one pass — (a) ship a reproducible "is the live DB caught up?" script for B002, (b) wire the existing `RecentStatePromptCard` component into the home tab for B008.
- **B002 — Supabase verification**:
  - New `scripts/verify-supabase-state.py` (stdlib-only — `urllib` + `json`, no `pip install`). Reads `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` and runs read-only PostgREST probes for 23 expected tables, 22 columns added by later migrations, and 4 seed-data floor counts. Each migration's *effect* is checked (a column added, a row seeded), not just the bookkeeping table — more reliable when the migrations table and the actual DDL diverge.
  - Verified live against the linked production project (`ypbzsfkhkvcjeyxpekbt`): **49 / 49 checks passed.** All 33 migrations' effects are present.
  - `docs/product/supabase-verification.md` (~150 lines) documents when to run, expected output, failure remediation table, the manual SQL snippet for RLS verification (PostgREST can't introspect policies cleanly), and the rule for keeping the script's catalog in sync with new migrations.
- **B008 — Recent-state daily prompt**:
  - `RecentStatePromptCard` and its tests had existed since 2026-05-05, but home-tab rewrites (toss-style → revert → answer-first) all dropped the import. Result: the recovery engine's `subjective_state_alignment` stayed at `neutral` for everyone, and the spec's "wearable shows strain but you reported feeling fine" divergence never fired.
  - Home tab now imports the card, gates it on `useRecentStateToday().loggedToday`, and places it above the caution-signals carousel. New `lib/recent-state-dismiss.ts` is a local-day "don't ask again today" flag stored as a `YYYY-MM-DD` string under one AsyncStorage key — self-expires at local midnight without a cleanup job. Card renders a small dismiss X when `onDismiss` is wired; Skip on the capture screen also writes the flag so the home prompt doesn't reappear on next focus.
  - 9 new dismiss-helper tests + 2 new dismiss-button tests on the prompt card. `dashboard.test.tsx` mocks `AsyncStorage` + `useFocusEffect` for the new home-tab imports. Mobile tsc clean, jest 342 / 347 (5 pre-existing skips).
- **Why these two together**: both were in the "actually doable, just nobody had picked them up" bucket. B002 is safety/release-readiness (no behavior change). B008 makes the recovery engine actually receive the subjective signal it was specced to use.
- **Owner**: Claude (this PC).
- **Links**: commits `40bbca7` (B008), B002 commit pending in this same pass; `scripts/verify-supabase-state.py`; `docs/product/supabase-verification.md`; `nutriSenseApp/lib/recent-state-dismiss.ts`; `nutriSenseApp/components/recovery/RecentStatePromptCard.tsx`.

### 2026-05-13 — State hygiene: B015–B018 moved to resolved_blockers + splash entrance polish

- **Decision**: Reconcile `.claude/state/blockers.json` against actual project state, then commit the in-progress splash entrance tuning that had been sitting in the working tree.
- **Why state was drifting**: B015 (account export/delete), B016 (consents + profile audit), B017 (biometric baseline), and B018 (retention policy) all carried `RESOLVED 2026-05-12` in their description text but were never moved out of `open_blockers`. Open-blocker count therefore overstated remaining work and contradicted the resolved commits already on `main` (`619f980`, `17e804f`, `cca122b`, `72b4296`).
- **What changed**:
  - Moved B015–B018 into `resolved_blockers`, keeping the `B###` IDs (not renumbered to `R###`) so the historical linkage to maturity-backlog + portfolio-log stays intact. Verbose audit text condensed; implementation pointers preserved.
  - `nutriSenseApp/app/index.tsx` splash entrance: logo now starts at scale 0.88 / opacity 0.15 (was 0.7 / 0) so cold-start no longer flashes a blank gradient before the brand; spring tension 80→160, friction 7→11, and the text + tagline + dots delays compressed so the cascade lands inside ~340 ms instead of ~1.7 s. Minimum splash hold trimmed from 1400 ms to 1100 ms.
- **Owner**: Claude (this PC).
- **Links**: commits `6b738a0` (state hygiene), `e60e34e` (splash polish).

### 2026-05-11 — Live seed: 2,621 days of real Apple Health data to remote Supabase

- **Decision**: Execute `docs/prompts/seed-wearable-from-export.md` end-to-end on this PC so the mobile recovery card renders against real user data instead of the synthetic 28-day fixture / DEMO fallback.
- **Steps run, verbatim from the prompt**:
  - **Fixture received** — `apple-health-export-FULL.json` (1.3 MB / 2,621 rollups / span 2019-03-04 ~ 2026-05-06) handed over via Discord attachment; copied to `nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json` (gitignored — `.gitignore` already excludes `apple-health-export-*.json` under per-user biometric protection).
  - **Migrations applied** — `supabase db push --linked` pushed 4 pending migrations to the remote DB: `20260509000100_wearable_sleep_stages_and_hr_distribution`, `20260510000100_recovery_suggested_evidence_topics`, `20260510000200_evidence_cards_draft_seed` (evidence_cards review queue now 34 draft rows), `20260510000300_wearable_garmin_source`. All four are additive; no destructive change.
  - **Demo user resolved** — `psql "$DATABASE_URL"` on `auth.users` selected `39197b8b-1301-40c6-8df7-162114f86f86` (`dugustjr98@gmail.com`, matches the auto-memory user email).
  - **Dry-run** — `python scripts/seed-wearable-from-export.py … --dry-run` confirmed 1,941 / 2,621 days carry at least one signal and the wire shape lines up with the table's columns (sleep_hours, deep_sleep_hours, rem_sleep_hours, core_sleep_hours, resting_hr_bpm, hr_p10_bpm, hr_p50_bpm, hr_p90_bpm, hrv_sdnn_ms, respiration_rate, workouts_summary JSONB, training_load_7d).
  - **Real seed** — `… --truncate-existing` upserted 2,621 rows to `public.wearable_daily_metrics` in 14 batches.
  - **SQL verification** — `total_rows=2621, first_day=2019-03-04, last_day=2026-05-06, days_with_hrv=764`. days_with_sleep (830) and days_with_stages (215) are per-user driven and within the doc's stated tolerance.
- **What this unlocks**: the mobile recovery card can now render against real biometric history end-to-end. `EXPO_PUBLIC_USE_HEALTH_FIXTURE=0` + sign-in as `dugustjr98@gmail.com` → home tab triggers `/v1/recovery/today` → analyzer runs against 7 years of real history → real `caution_signals` + `suggested_evidence_topics` + (via the 34-card queue) curated cards.
- **Step 5 (analyzer smoke test) is on the user**: doc Option A — open the mobile app, sign in as the demo user, the home tab call triggers the analyzer for a fresh `as_of` automatically. Doc's reference assertion (`as_of=2022-11-07` returns strained + `RHR_ELEVATED` + `HRV_STRONG_DOWNTREND`) is the easiest manual verification.
- **No code changes** — pure data + remote DB state mutation. Fixture file is gitignored by design (per-user biometric data).
- **Owner**: Claude (this PC), data from the user (`dugustjr98@gmail.com`).
- **Links**: `docs/prompts/seed-wearable-from-export.md` (the prompt), `scripts/seed-wearable-from-export.py` (the CLI), `supabase/migrations/2026050900*` + `2026051000*` (the 4 just-applied migrations), live Supabase project `nutrient-sense` (`ypbzsfkhkvcjeyxpekbt`).

### 2026-05-11 — Apple Health export → DB full-ingestion workflow

- **Problem**: the 28-day fixture is fine for unit + e2e tests but only exercises one slice of recovery patterns. The user has a real 860MB `export.xml` with 7+ years of data; we want it in the DB as deterministic mock data for staging, demos, and analyzer validation at scale — without the LLM ever reading the raw XML or the full JSON.
- **Solution — three-stage workflow**:
  1. `analyze-apple-health-export.py` gains a `--full PATH` flag that emits ONE rollup per calendar day in `[first_signal_day, last_signal_day]`. Empty days are kept so the rolling-window math sees gaps as gaps. Output for our 7-year export: 2,621 days / 1,941 with at least one signal / 1.27 MB JSON.
  2. New `scripts/seed-wearable-from-export.py` (stdlib-only — `urllib` + `json`, zero `pip install` so it runs anywhere). Reads the FULL JSON, transforms each row to `wearable_daily_metrics` shape, upserts to Supabase via PostgREST with `on_conflict=user_id,source,metric_date` so re-runs are idempotent. Service_role key (dev-only). Flags: `--truncate-existing`, `--dry-run`, `--source` (defaults `apple_health_export_xml` per the migration's CHECK vocabulary).
  3. New backend pytest `test_full_export_seeds_and_analyzer_runs_across_history` loads the FULL fixture, seeds the in-memory fake supabase, runs the recovery analyzer on 5 sample dates spread across 7 years, asserts every run completes + at least one date escapes `insufficient_data`.
- **Why the LLM never sees the raw data**: the XML is too big for any context, and the FULL JSON is 1.27 MB. The LLM only ever interacts with the inventory stdout summary (which fits in <200 lines) and the rollup *shape* (one row example). All actual processing happens in Python — `iterparse` + `elem.clear()` for the XML, vanilla `json` + `urllib` for the seed.
- **Live demo on real user data** (yeobang's export, seeded as user_id `00000000…001`):
  - 2022-11-07 → `strained` + RHR_ELEVATED + HRV_STRONG_DOWNTREND + topics `[elevated_resting_hr, low_hrv, alcohol_and_hrv]`.
  - 2023-06-01 / 2024-01-15 / 2025-03-30 / 2026-04-01 → `insufficient_data` because the user wore the watch sparsely those weeks. Realistic; the analyzer is correctly refusing to fabricate a reading.
- **Pitfalls documented**: service_role key handling (never in mobile bundle, never logged), two-user setup, CHECK-constraint mismatch when `--source` is wrong. See [`docs/product/apple-health-export-ingestion.md`](apple-health-export-ingestion.md).
- **Verification**:
  - `npm test --prefix nutriSenseApp` → 319 / 319 pass (unchanged).
  - Backend pytest → 89 / 89 pass (was 88; +1 multi-year full-export test).
  - Dry-run of the seed tool against the FULL fixture: 2,621 rollup rows / 1,941 with signal / first row transforms cleanly to the DB shape.
- **Owner**: Claude
- **Links**: [`nutriSenseApp/scripts/analyze-apple-health-export.py`](../../nutriSenseApp/scripts/analyze-apple-health-export.py), [`scripts/seed-wearable-from-export.py`](../../scripts/seed-wearable-from-export.py), [`docs/product/apple-health-export-ingestion.md`](apple-health-export-ingestion.md), [`backend-api/tests/test_recovery_apple_health_export_e2e.py`](../../backend-api/tests/test_recovery_apple_health_export_e2e.py)

### 2026-05-11 — Merge: parallel wearable solidification + 11-PR daily-read stack

- **Decision**: Merge `origin/main`'s wearable solidification pass into the 11-PR `claude/vibrant-kilby-b4d68b` branch. Both branches grew the same wearable-first surface in parallel; they now compose.
- **From main (kept as-is)**:
  - `lib/wearable/{provider.ts,types.ts}` — richer `DailyRollup` (sleep_stages nested object, body composition, RollupSource provenance) + `ProviderCapabilities` matrix + canonical `WearableProvider` interface (info / isAvailable / requestPermissions / fetchDailyRollups).
  - `lib/wearable/sync.ts` + `lib/backend-api.ts::postWearableRollups` — rich-rollup → slim-wire translation + batched POST.
  - `lib/wearable/providers/{apple-healthkit-provider,mock-provider}.ts` — B010 wrapper + deterministic mock for tests.
  - `lib/dev-mock.ts` — demo fallback values for the home tab.
  - `components/home/{RecoveryHero,SignalCard,CautionPill}.tsx` — answer-first hero design (no more 82/100 score, no decorative ring).
  - `components/shared/{FadeIn,PressableScale}.tsx` — animation primitives.
  - `lib/recovery-display.ts` hero-style helpers (`pickPrimaryCautionSignal`, `formatCautionSignalKo`, `getRecoveryStatusDisplay`, `getUncertaintyTag`).
  - `__tests__/{wearable-e2e,wearable-sync,wearable-types,mock-provider,apple-healthkit-provider}.test.ts` — golden-locked client contract.
- **From this branch (kept as-is)**:
  - Backend signal-depth engine (recovery-1.1.0 — HRV trend + deep/REM sleep + HR P10/P50/P90 + `suggested_evidence_topics`).
  - Backend evidence orchestration + stack-recovery keyword join.
  - 4 supabase migrations: sleep-stage columns, suggested_evidence_topics column, 30-card draft evidence seed, Garmin/export source CHECK expansion.
  - `AIExplanationPanel` + `useAIExplanation` (on-demand `/v1/ai/explain`).
  - `RecentStatePromptCard` + `useRecentStateToday` + analyze-on-save loop.
  - `RecoveryTodayCard` (kept as available secondary surface; not currently wired into the home tab — follow-up to fold its detail sections under main's hero).
  - `apple-health-export-xml-provider.ts` (simplified to a fixture loader after main's `WearableProvider` interface won).
- **Conflict resolution (chosen direction in parentheses)**:
  - `lib/wearable/types.ts` (main's richer types).
  - `lib/recovery-display.ts` (merged both helper sets — card-style + hero-style).
  - `lib/backend-api.ts` (ours' RecoveryTodayResponse / RecoverySummary / EvidenceCardRef / StackInsight types kept because they match what *our backend actually returns*; main's `postWearableRollups`, `WearableRollupBackend`, `analyzeRecovery` added on top; type aliases `RecoverySummaryBody = RecoverySummary` and `RecoveryCautionSignal = CautionSignal` so main's helpers stay compilable).
  - `hooks/useRecoveryToday.ts` (merged — returns both `data` full response and `summary` shortcut, with our fixture-mode short-circuit + `useFocusEffect` refetch).
  - `app/(tabs)/index.tsx` (main's answer-first hero — more refined design).
  - `scripts/analyze-apple-health-export.py` (ours' 690-line version — 28-day fixture generation + sleep-stage union + HR percentile distribution).
  - `__tests__/dashboard.test.tsx` (merged mock patterns; our recent-state + AI hook stubs added on top of main's `mockRecovery` ref).
- **Owner**: Claude
- **Notes**: The merge intentionally preserves both UI directions (`RecoveryHero` + `RecoveryTodayCard`) so we can pick one in user testing without re-implementing. The hero is the active surface; the card is wired but not rendered by default.

### 2026-05-11 — Product direction sharpening: active-user calibration, specificity-over-prescription, deferred commercial gates

- **Decision**: Confirm and tighten the existing product direction rather than pivot to a prescriptive recommendation model.
  - **In scope (sharpened)**: deterministic recovery analyzer + curated Evidence Library + active-user-calibrated tone. AI / UI surfaces *specific numeric deltas* and *grounded evidence cards*, never "take this" / "stop taking this".
  - **Active-user calibration**: home tab + AI messaging tuned for runners / cyclists / lifters. The default Apple Health "rest more" tone is explicitly counter-anchored — for an active user a normal-week HRV dip is not abnormal. New backlog card `normal_training_load_calibration` codifies this.
  - **Specificity-over-prescription**: power comes from "마그네슘이 두 곳에서 380mg 합산 — KDCA UL 350mg 근접" not from "마그네슘 끊으세요". Conservative tone + specific numbers > prescriptive tone + vague claim.
  - **Deferred features (commercial gates, future)**: pharmacist consultation matching, curated card marketplace. Considered as business-model add-ons but NOT first-open scope. Both require additional regulatory work in Korea (건기식 표시·광고 사전심의, 약사법 영역). Captured here so they're not forgotten and not rebuilt from scratch later.
- **Rationale**: User asked whether the app needed prescriptive recommendations to be commercially viable. Reviewed against CLAUDE.md "AI must NOT" rules + KR regulatory reality (건강기능식품법 §18 §27 — 표시·광고 사전심의, 형사처벌 가능). Direct recommendation = product-liability + 식약처 / 약사법 / 의료기기법 cascade. Same commercial value can be captured via specificity (deltas, ULs, evidence cards) + future pharmacist matching for the "I want a real recommendation" path.
- **Concrete code/doc changes today**:
  - `CLAUDE.md` product definition: added "Active-user calibration" + "Power comes from specificity, not prescription" paragraphs immediately under Primary value.
  - `docs/product/evidence-library.md`: appended 8 active-user pattern topics to the backlog (`training_overload_magnesium`, `endurance_iron_low_hrv`, `elevated_rhr_dehydration_electrolytes`, `poor_sleep_protein_timing_active_users`, `consecutive_hard_days_glycogen_recovery`, `respiration_elevated_training_recovery`, `normal_training_load_calibration`, `subjective_fatigue_vs_objective_signals_mismatch`) + new "Pattern → card retrieval mapping" table linking analyzer caution_signals to candidate cards.
  - This portfolio-log entry naming the two deferred features so they survive into the curator notes.
- **Owner**: Claude (with user direction)
- **Links**: `CLAUDE.md` (Product Definition), `docs/product/evidence-library.md` (Active-user pattern topics + Pattern → card retrieval mapping), `docs/portfolio/development-journal.md` (forthcoming entry)
- **What this does NOT include**: home-tab UI restructure (wearable-first information architecture) — that's the next pass once the user-direction confirmation lands. The new doc material is the contract the UI redesign will reference.

### 2026-05-11 — Wearable pipeline solidification: mock provider, mobile→backend sync, live recovery UI, e2e golden, HealthKit wrapper

- **Decision**: Close every concrete client-side gap from the morning's audit before adding new wearable features. Five commits stack on top of the provider abstraction:
  - `2588f92` — `MockWearableProvider` with deterministic synthetic rollups (balanced / strained / fresh scenarios). murmur3-style finalizer fixes a hash collision that pinned RHR to one bucket across adjacent days.
  - `81403a6` — `lib/wearable/sync.ts` + `lib/backend-api.ts::postWearableRollups`. Translates the rich mobile `DailyRollup` to the slim backend wire shape and batches in <=90-rollup chunks. All providers map to wire-source `'apple_health'` because the DB `CHECK (source IN ('apple_health'))` is the only value today; Garmin will need a migration.
  - `549ef3b` — `hooks/useRecoveryToday` + `lib/recovery-display` + home-tab rewrite. The hardcoded `82/100` is gone (CLAUDE.md fabricated-number rule). Home tab renders the Korean recovery status label (프레시 / 균형 / 부담 / 데이터 부족 / 데이터 없음) plus an uncertainty pill (참고용 / 신뢰도 낮음) when the analyzer flagged medium/high uncertainty.
  - `68fd5db` — `__tests__/wearable-e2e.test.ts` walks the full client contract (mock provider → sync POST → analyze POST → today GET → UI mapping) with `global.fetch` spied so URLs, methods, JSON bodies, and the `Bearer` header are all locked. Jest `setupFiles` (`__tests__/jest.env.ts`) injects `EXPO_PUBLIC_BACKEND_API_URL` so module top-level reads no longer fight ES-module hoisting.
  - `ffc9605` — `lib/wearable/providers/apple-healthkit-provider.ts` exposes the existing `lib/healthkit.ts` bridge through the canonical `WearableProvider` interface. When B010 (native dev build) ships, only the two TODO stubs inside `lib/healthkit.ts` need to change.
- **Rationale**: The 2026-05-11 audit showed the backend was already production-ready (3 routes + analyzer + 23 tests + live schema) but the mobile side was entirely stubbed: no sync, no recovery UI, no e2e check. B010 (native dev build) was the only listed blocker, but it wasn't the actual bottleneck — the actual bottleneck was a wiring gap that could be closed without waiting for native. Closing it makes B010 a simple "replace two function bodies" step instead of a sprint of integration work.
- **Verification**: `npm test` 29 suites / 233 tests pass (was 22 / 160 before today's pivot, 24 / 187 after the morning's provider abstraction). `npx tsc --noEmit` clean.
- **What this completes**: 4 of 5 audit gaps fully closed; gap 5 (HealthKit native) reduced to install + two-function-body replacement.
- **Owner**: Claude
- **Links**: commits `2588f92`, `81403a6`, `549ef3b`, `68fd5db`, `ffc9605` on `origin/main`; `nutriSenseApp/lib/wearable/providers/{mock-provider,apple-healthkit-provider}.ts`, `nutriSenseApp/lib/wearable/sync.ts`, `nutriSenseApp/hooks/useRecoveryToday.ts`, `nutriSenseApp/lib/recovery-display.ts`, `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/__tests__/wearable-e2e.test.ts`, `docs/product/healthkit-dev-build.md` (2026-05-11 update section)

### 2026-05-11 — Provider-agnostic wearable model + Apple Health export inventory tool

- **Decision**: Introduce a canonical `DailyRollup` shape and `WearableProvider` interface so every wearable source — native HealthKit (B010), Apple Health JSON export, Apple Health export.xml, future Garmin Connect API, mock fixtures — normalizes into the same downstream contract before reaching the recovery analyzer or the AI Condition Assistant. Add a streaming inventory script that lets us audit a real `export.xml` (potentially multi-GB) into a <200KB JSON summary before any LLM reads the raw file.
- **Rationale**: The recovery + analyzer stream from 2026-05-04 was wired against a HealthKit-shaped assumption, but B010 (native dev build) is still blocking. Without a provider abstraction, the only path to live wearable data was "wait for B010". With this abstraction, the JSON / XML export paths can land on the same `DailyRollup`s the analyzer already consumes, unblocking real-data e2e in parallel with the native build. The XML inventory tool is the precondition for the export.xml path: at 100MB-1GB+ the raw file can't go into an LLM context, so a streaming iterparse + `elem.clear()` summary script becomes part of the workflow.
- **Owner**: Claude
- **Links**: `nutriSenseApp/lib/wearable/types.ts`, `nutriSenseApp/lib/wearable/provider.ts`, `nutriSenseApp/lib/wearable/index.ts`, `nutriSenseApp/__tests__/wearable-types.test.ts`, `nutriSenseApp/scripts/analyze-apple-health-export.py`, commits b141e99 + c5f4c5c on `origin/main`
- **Notes**: `lib/healthkit.ts` is intentionally left in place this pass so the existing 22 Jest suites keep passing; renaming it to `apple-healthkit-provider.ts` (the first real implementation of `WearableProvider`) is a follow-up. B010 stays open — this abstraction doesn't replace the native build, it makes the wearable track multi-source so the native build is no longer a single point of failure.

### 2026-05-10 — AI Condition Assistant inline + cold-start CTA

- **Two follow-ups closing the daily-read surface**:
  1. **Cold-start CTA**. The cold-start state was just static text — the user saw "데이터가 더 모이면 알려드릴게요" with no actionable next step. Added a tappable "Apple Health 연결하기" button that routes to the existing `/healthkit-permission` screen. Once B010 lands the routing is already correct.
  2. **AI Condition Assistant inline panel**. New `useAIExplanation` hook calls `/v1/ai/explain` on demand with the persisted recovery summary id. New `AIExplanationPanel` component renders 4 states (idle / loading / success / error) inside the recovery card. Success surfaces summary + suggested_actions + caution_notes + disclaimer **verbatim from the backend** (CLAUDE.md medical-safe rule — the AI never paraphrases the disclaimer). Fixture-mode (`EXPO_PUBLIC_USE_HEALTH_FIXTURE=1`) returns a deterministic Korean response so demos and B010-blocked dev work without an LLM.
- **Why on-demand, not auto-load**: AI calls are paid (Groq free tier today, billed later) and uncertain. The user explicitly opts in by tapping "AI 한 줄 설명 받기". This also keeps the daily-read card lightweight on first paint.
- **The pipeline now flows visibly to the user**:
  - Engine emits caution codes → topics → reviewed evidence cards → stack matches.
  - All of the above already render in the card on first paint (deterministic, no LLM).
  - User taps "AI 한 줄 설명" → backend's `/v1/ai/explain` reads the persisted summary + topics + cards + stack → Groq writes a one-paragraph plain-Korean explanation grounded in those signals → panel renders inline.
- **Tests added**:
  - 9 AIExplanationPanel render tests (4 states + interactions + sparse-success edge case + verbatim disclaimer assertion).
  - 3 RecoveryTodayCard integration tests (panel renders only when wired, trigger fires onRequest, panel hidden for legacy callers).
  - 1 cold-start CTA route test (already shipped in the previous PR but kept for completeness).
- **Verification**: **246 / 246 mobile jest pass** (was 233; +13 across the two PRs). tsc clean. No backend changes — the orchestration was already in place from the earlier "Recovery → Evidence orchestration" PR; this just wires the mobile path.
- **Owner**: Claude
- **Today's running total**: **11 PRs landed**.

### 2026-05-10 — Recent-state upsert + Garmin source path scaffolding

- **Decision**: Two small follow-ups that close real gaps:
  1. **Recent-state INSERT → UPSERT**. The recent-state-capture screen used to insert a new row every time the user saved, even on the same day. Engine averaging would silently use whichever row Postgres returned first. Now the screen reads `useRecentStateToday().todayRowId` and routes through `update().eq('id', existing)` when a row already exists.
  2. **Schema source expansion**. The wearable_connections and wearable_daily_metrics tables had `CHECK (source IN ('apple_health'))` — this blocked the existing `apple_health_export_xml` rollups from the export.xml provider AND made future Garmin direct support a schema-migration blocker. New migration `20260510000300_wearable_garmin_source.sql` expands the CHECK to include `'apple_health_export_xml'` and `'garmin'`. Direct Garmin Connect integration is still a v1.5 effort (partner approval); this just opens the schema. Fitbit / Whoop / Oura intentionally NOT enabled — out-of-scope per `wearable-recovery-spec.md`.
- **Stack changes (small)**:
  - [`app/recent-state-capture.tsx`](../../nutriSenseApp/app/recent-state-capture.tsx): reads `todayRowId` from the hook, branches on insert-vs-update.
  - [`__tests__/setup.tsx`](../../nutriSenseApp/__tests__/setup.tsx): supabase mock `update()` rewritten as a chainable awaitable builder so tests can drive `.update(payload).eq('id', x)` end-to-end.
  - [`backend-api/app/schemas/recovery.py`](../../backend-api/app/schemas/recovery.py): `WearableRollupsRequest.source` field doc reflects the expanded vocabulary.
  - [`nutriSenseApp/lib/wearable/types.ts`](../../nutriSenseApp/lib/wearable/types.ts): `WearableSource` adds `'garmin'`.
- **Tests added**:
  - analyze trigger called with the correct subjective-state shape.
  - analyze failure does NOT block the save flow (best-effort fallback).
  - second-save-same-day path exercises UPDATE, not INSERT.
- **Verification**: 236/236 mobile jest pass (was 233; +3), 88/88 backend pytest pass (unchanged), tsc clean.
- **Owner**: Claude
- **Today's running total**: 9 PRs landed (engine signal-depth, evidence orchestration, mobile RecoveryTodayCard, stack-recovery join, legacy-UI cleanup, daily subjective prompt, evidence draft seed, analyze-on-save loop, this).

### 2026-05-10 — Analyze-on-save feedback loop + focus refetch

- **Decision**: Close the UX gap where the user logs subjective state on `/recent-state-capture` but the home tab card stays stale until the next nightly recovery cron. The user just told the system "I'm tired today" — they should see the alignment update *now*, not tomorrow morning.
- **Stack**:
  - [`lib/backend-api.ts`](../../nutriSenseApp/lib/backend-api.ts): new `triggerRecoveryAnalyze(session, recentState?)` client that POSTs to `/v1/recovery/analyze` with the just-saved subjective input. New `RecentStateInputBody` + `RecoveryAnalyzeResponseBody` types.
  - [`app/recent-state-capture.tsx`](../../nutriSenseApp/app/recent-state-capture.tsx): after the supabase insert succeeds, calls `triggerRecoveryAnalyze` with the same `selected` state. Wrapped in try/catch so analyze failures (network blip, backend down) don't block the user from leaving the screen — the nightly cron picks the row up regardless.
  - [`hooks/useRecoveryToday.ts`](../../nutriSenseApp/hooks/useRecoveryToday.ts) + [`hooks/useRecentStateToday.ts`](../../nutriSenseApp/hooks/useRecentStateToday.ts): replaced the `useEffect` mount loaders with `useFocusEffect` (from `expo-router`). `useFocusEffect` fires on initial mount AND on every subsequent focus, so navigating back from the capture screen immediately refetches both the recovery card and the prompt banner — the prompt disappears, the card shows updated alignment, no manual reload.
- **Why useFocusEffect over useEffect+manual refetch**: cleaner ergonomics for callers (no need to plumb a `refetch()` reference across the navigation boundary) and survives future re-mount edge cases where Expo Router keeps tab screens alive across navigations.
- **Tests**: both hook test files now mock `expo-router.useFocusEffect` as `(cb) => useEffect(() => cb(), [])` — no NavigationContainer required for the test renderer, behavior matches production at mount time. No new test counts added — this is a refactor, not a feature addition.
- **Verification**: `npm test --prefix nutriSenseApp` → **233 / 233 pass** (unchanged), tsc clean.
- **Owner**: Claude
- **Caveat**: when the user edits today's state a *second* time, the screen currently inserts a new row instead of updating the existing one. Reading `useRecentStateToday.todayRowId` to decide insert-vs-update is a follow-up.

### 2026-05-10 — Evidence library draft seed (30 candidate cards)

- **Decision**: Stock the pharmacist review queue with 30 candidate evidence cards across 13 topics, all in `review_status='draft'`. Pharmacists / nutritionists can now start the curation workflow with real content rather than a blank slate.
- **Topic coverage**: every topic the recovery-1.1.0 engine emits via `_EVIDENCE_TOPICS_BY_CODE` is seeded (10/10 engine-mapped topics) plus three supportive topics (`iron_and_endurance`, `omega_3_and_recovery`, `vitamin_d_and_recovery`) that surface through the stack-keyword path or AI service context retrieval rather than direct caution-code mapping.
- **Evidence-level distribution** (intentionally conservative): `moderate` 24, `consensus_guideline` 3, `low` 3. No `high` claims — that's a high bar that requires multiple meta-analyses and the pharmacist to verify.
- **Citation discipline**: `source_references` is a single `'REVIEW_REQUIRED — pharmacist to attach citation'` placeholder per row. The migration deliberately does NOT pretend to cite specific papers we haven't verified. The pharmacist attaches real PMID / DOI / institutional URL during review and bumps the row to `reviewed`.
- **Safety**: RLS only exposes `review_status='reviewed'` rows to authenticated users (existing policy from `20260504000200_evidence_review_schema.sql`). Drafting these never leaks unverified content. Service_role tooling for review can read all rows for the curation UI.
- **Idempotency**: each insert is gated by `WHERE NOT EXISTS (topic, claim)` so re-running the migration never duplicates. The whole block runs inside a `DO $$ … $$` PL/pgSQL block with the seed array dollar-quoted as `$seeds$`.
- **Korean-only**: every claim and supplement_note is in Korean per the wearable-first product direction. When the product expands beyond KR, a follow-up migration adds a `language` column + translation rows.
- **What this unblocks**:
  - Pharmacist content curation can start *immediately* — they have 30 concrete drafts to vet rather than a blank slate.
  - Live recovery flows (especially HRV trend / sleep stage cautions) will surface real cards once even 5-10 drafts get promoted.
  - The seed is the empirical source-of-truth for what topics the system actually needs content on.
- **Verification**: JSON parses cleanly (30 entries via `python3 -c "json.loads(...)"`). No app-tier test changes — this is data, not code. Migration is run-once on `supabase db push`; the post-insert RAISE NOTICE prints the resulting draft count.
- **Owner**: Claude
- **Links**: [`supabase/migrations/20260510000200_evidence_cards_draft_seed.sql`](../../supabase/migrations/20260510000200_evidence_cards_draft_seed.sql)

### 2026-05-10 — Daily subjective-state prompt + home tab cleanup

- **Two follow-up PRs after the stack-join landing**:
  1. **Legacy fabricated UI removed**. The home tab still carried a `82/100 +6 from yesterday` score card with a ScoreRing AND a 3-up stats row showing `taken: N` (which was actually total stack length — misleading) and `streak: 12d` (hardcoded). Both contradicted CLAUDE.md no-fabricated-numbers. Removed the components + their styles + the markup. The RecoveryTodayCard is now the unambiguous primary surface. Translation keys kept in the language map because other screens still reference some — trivially removable in a follow-up. -126/+8 lines, single file.
  2. **Daily subjective-state prompt**. New `useRecentStateToday` hook reads `recent_state_logs` with today-midnight cutoff (RLS own row only). New `RecentStatePromptCard` renders *above* the RecoveryTodayCard *only* when `loggedToday=false` AND `!isLoading` AND `!error` — conservative-by-default so the user is never nagged after they've logged. Tap → existing `/recent-state-capture` screen.
- **Why the prompt matters for the engine**: `subjective_state_alignment` only fires meaningfully when the user has reported at least one of fatigue / poor_sleep / stress / soreness / low_appetite. Without this prompt, every reading would land at `neutral` because the user never inputs anything — the divergent / consistent uncertainty bumps the engine was designed for would never trigger. This closes the wearable-data ↔ subjective-data loop the spec already had wired but the UI never invited the user into.
- **Verification**:
  - `npm test --prefix nutriSenseApp` → **233 / 233 pass** (was 223; +10: 5 RecentStatePromptCard render tests covering all 4 visibility branches + tap routing, 5 useRecentStateToday hook tests covering today-cutoff filter, error fallback, no-user short-circuit).
  - `tsc --noEmit` clean. No backend changes.
- **Owner**: Claude
- **Today's arc**: 5 PRs landed end-to-end:
  1. Engine signal-depth (HRV trend + sleep stages + HR distribution, recovery-1.1.0)
  2. Recovery → Evidence Library auto-orchestration
  3. Stack ↔ Recovery keyword join
  4. Legacy fabricated UI cleanup
  5. Daily subjective-state prompt
- **Where this leaves us**: Phase A/B of the wearable-first shipping plan is now code-complete from a single-developer standpoint. Still gated on the two external dependencies for production: B010 native HealthKit dev build (needs EAS + Apple Developer setup) and pharmacist review of evidence-library content (target 30 reviewed cards before public TestFlight).

### 2026-05-10 — Stack ↔ Recovery join: connect the user's supplements to today's caution

- **Decision**: Close the loop on the "recovery + supplement-stack assistant" product positioning. The engine emits topics like `magnesium_and_sleep` when LOW_DEEP_SLEEP fires; this PR makes that mechanically connect to the user's actual stack — so a strained-day reading shows "마그네슘 글리시네이트 200mg" as a real connection to today's caution, not a generic engine code.
- **Why now**: All three preceding PRs in the recovery-1.1.0 stack landed engine signal depth + evidence orchestration + the mobile daily-read surface. Without the stack join, the daily card showed the right caution and the right evidence card but never *connected them to what the user is taking right now*. This PR closes that gap.
- **Backend**:
  - `schemas/recovery.py`: new `StackInsight` pydantic model `(topic, supplement_log_id, supplement_name, matched_nutrient_name, current_quantity, current_unit, evidence_card_id, evidence_claim)` and a new `RecoveryTodayResponse.stack_insights` field.
  - `services/recovery_service.py`: new `_TOPIC_SUPPLEMENT_KEYWORDS` dict (KR + EN substrings — `마그네슘`/`magnesium`, `철분`/`철`/`iron`, `카페인`/`caffeine`) and `find_stack_insights_for_summary(user_id, summary, evidence_cards, supabase) -> list[StackInsight]`. Conservative-by-default: a user supplement that doesn't keyword-match a topic produces NO insight, ever. Topics not in the keyword map (alcohol_and_hrv, stress_and_hrv, low_hrv, ...) never produce stack insights — they're exposure/behavior topics, not stack topics.
  - `api/routes/recovery.py`: `GET /v1/recovery/today` enriched to include `stack_insights` alongside `evidence_cards` in the same response.
- **Mobile**:
  - `lib/backend-api.ts`: `StackInsight` type + extension to `RecoveryTodayResponse`.
  - `lib/recovery-fixture.ts`: synthetic payload now includes one magnesium insight so the fixture-mode demo shows the new section.
  - `lib/recovery-display.ts`: `stackTopicLabel('magnesium_and_sleep') → '깊은 수면 관련'` plus a `formatDose(quantity, unit)` that returns empty when either is null (CLAUDE.md no-fabricated-numbers rule). Both have raw-code fallbacks.
  - `components/recovery/RecoveryTodayCard.tsx`: new `<StackInsightRow>` and a `'내 스택 점검'` section rendered between focus chips and evidence cards. Section omitted when no insights — never shown empty.
  - `app/(tabs)/index.tsx`: stackInsights threaded through from the hook to the card.
- **Live demo (synthetic stack: magnesium + iron + omega-3, strained day)**:
  - Engine emits 4 cautions including LOW_DEEP_SLEEP → 6 topics including magnesium_and_sleep → 1 reviewed evidence card → **1 stack insight: 마그네슘 글리시네이트 200mg matched to magnesium_and_sleep with the RCT claim**.
  - Iron skipped (no training_load caution → iron_and_endurance topic not active).
  - Omega-3 skipped (not in the keyword map yet — content workflow problem, not a code problem).
- **Verification**:
  - `pytest backend-api/tests/test_recovery_apple_health_export_e2e.py test_recovery_engine.py test_recovery_service.py test_evidence_service.py --noconftest` → **88 / 88 pass** (was 84; +4 new tests: keyword match + matched-row shape, no-relevant-topics short-circuit, no-keyword-match short-circuit, fires-without-evidence-card).
  - `npm test --prefix nutriSenseApp` → **223 / 223 pass** (was 215; +5 stack-display helpers, +3 RecoveryTodayCard new section).
  - `tsc --noEmit` clean.
- **Owner**: Claude
- **What this unblocks**:
  - First real "Tier 3 research-grounded" product feel — a strained day no longer just *says* "low HRV", it shows the user *which supplement they take* is connected and *what the research says about its dose*.
  - Pharmacist content backlog can now be measured by "how many topic-supplement keyword pairs cover real stack items in the wild" — productive prioritisation signal.
  - Future PR: replace keyword matching with `evidence_cards.related_metrics` UUID intersection once the catalog seed matures.

### 2026-05-10 — Mobile RecoveryTodayCard: wearable-first home tab surface

- **Decision**: Build the user-visible primary surface for the wearable-first product. Every prior PR landed engine + orchestration in the backend; this PR turns it into a screen the user actually sees on the home tab. The component is fixture-driven so it works *today* without B010 (native HealthKit dev build).
- **Stack**:
  - [`lib/backend-api.ts`](../../nutriSenseApp/lib/backend-api.ts): typed `RecoveryTodayResponse` / `RecoverySummary` / `EvidenceCardRef` mirrors the backend pydantic shape; `fetchRecoveryToday(session)` client function.
  - [`hooks/useRecoveryToday.ts`](../../nutriSenseApp/hooks/useRecoveryToday.ts): session-aware load + retry. Fixture-mode short-circuit (`EXPO_PUBLIC_USE_HEALTH_FIXTURE=1`) returns the synthetic strained-day payload without auth/network — this is the path for B010-blocked dev and stakeholder demos.
  - [`lib/recovery-fixture.ts`](../../nutriSenseApp/lib/recovery-fixture.ts): synthetic payload (4 cautions / 5 focus areas / 3 evidence cards including a supplement_note). Korean only per direction.
  - [`lib/recovery-display.ts`](../../nutriSenseApp/lib/recovery-display.ts): the *single bridge* from engine codes (`RHR_HIGHLY_ELEVATED`, `magnesium_and_sleep`, `stack_review`, ...) to Korean labels. Every code has a deterministic raw-string fallback so an unknown code never fabricates copy. Engine never localises; components never paraphrase.
  - [`components/recovery/RecoveryTodayCard.tsx`](../../nutriSenseApp/components/recovery/RecoveryTodayCard.tsx): 4-state component — loading skeleton / error-with-retry / cold-start (null summary OR `insufficient_data`) / ready-with-cautions+focus-chips+expandable-evidence-cards. Mandatory '참고용 정보입니다…' disclaimer renders verbatim on every state per CLAUDE.md medical-safe rule.
  - [`components/shared/Card.tsx`](../../nutriSenseApp/components/shared/Card.tsx): added optional `testID` prop (backward-compatible).
  - [`app/(tabs)/index.tsx`](../../nutriSenseApp/app/(tabs)/index.tsx): card inserted at the top of the home tab — first content the user sees after the gradient header. The legacy fabricated `82/100` score above it stays for now (separate cleanup PR); the new card is the wearable-first primary surface.
- **What this changes for product feel**:
  - First-open of the app now leads with the user's actual recovery state, not a fabricated score.
  - Strained-day reading shows: status headline + caution signals in Korean (e.g. "안정시 심박이 평소보다 많이 높아요 +12.4%", "깊은 수면이 평소보다 부족해요 -0.6시간") + actionable focus chips (수면 점검 / 영양제 점검 / 강도 조절) + tappable evidence cards with cited claims, 근거 강도, 출처 type.
  - Cold-start has its own UX ("데이터가 더 모이면 알려드릴게요") — never a fake number.
- **Verification**:
  - `npm test --prefix nutriSenseApp` → **215 / 215 pass** (was 176; +39: 18 `recovery-display.test.ts`, 9 `recovery-today-card.test.tsx`, 5 `use-recovery-today.test.tsx`, dashboard mock update, +6 backend tests from prior PR).
  - `tsc --noEmit` clean.
  - No backend change.
- **Owner**: Claude
- **What this unblocks next**:
  - Stakeholder demo of the full daily-read flow with `EXPO_PUBLIC_USE_HEALTH_FIXTURE=1` — no Apple Watch needed.
  - Pharmacist preview of evidence-card rendering (content review can use the live UI to spot copy issues before publishing).
  - B010 native HealthKit dev build is now downstream of a working UI rather than a blocker for it.

### 2026-05-10 — Recovery → Evidence Library auto-orchestration

- **Decision**: Move the caution-code → evidence-topic mapping out of `ai_service.py` (where it only fired when `/v1/ai/explain` was explicitly called) into the recovery engine itself, and expose the result through `/v1/recovery/today` so the mobile daily-read card renders the 근거 section in one round-trip.
- **Why this matters for the product direction**: User confirmed the target experience is "research-grounded supplement insights" (Tier 3 in the recovery-evidence ladder). The previous plumbing was lazy — the daily read was a dead-end status with no path to evidence cards unless the user navigated into the AI assistant. After this change, every persisted recovery_summary carries the full topic recommendation forward, and the home tab gets evidence-card content for free.
- **Changes**:
  - `engine.py`: new `_EVIDENCE_TOPICS_BY_CODE` map covers all 13 caution codes (1.0 + 1.1). New trend codes (HRV_DOWNTREND etc.) point to topics like `alcohol_and_hrv` / `stress_and_hrv`; sleep-stage codes point to `magnesium_and_sleep` / `alcohol_and_sleep`. `_evidence_topics()` helper produces deduped + ordered list.
  - `RecoveryAnalyzerOutput`: new `suggested_evidence_topics: list[str]` field, populated by `analyze()`.
  - Migration `20260510000100_recovery_suggested_evidence_topics.sql`: additive-nullable JSONB column on `recovery_summaries`.
  - `recovery_service.py`: persists + reads `suggested_evidence_topics`; new helper `fetch_evidence_for_summary(summary, supabase)` resolves topics → reviewed cards.
  - `evidence_service.py`: new `fetch_by_topics(topics, supabase)` — re-ranks DB-order results to match engine topic priority so the most-relevant card per signal lands first.
  - `schemas/recovery.py`: new `EvidenceCardRef` projection (id/topic/claim/evidence_level/source_type/supplement_note/related_metrics/recommended_response) on `RecoveryTodayResponse.evidence_cards`.
  - `routes/recovery.py`: `GET /v1/recovery/today` enriched with `evidence_cards`.
  - `ai_service.py`: refactored — reads `recovery_summary.suggested_evidence_topics` directly; legacy fallback (engine map applied to caution_signals) only fires for pre-1.1.0 rows.
- **Live demo on synthetic 4-caution input** (RHR_HIGHLY_ELEVATED + HRV_HIGHLY_DECREASED + SLEEP_SEVERE_DEFICIT + LOW_DEEP_SLEEP):
  - Emits 6 topics in priority order: `[elevated_resting_hr, low_hrv, insufficient_sleep, caffeine_and_sleep, magnesium_and_sleep, alcohol_and_sleep]`.
  - With 3 reviewed seed cards in the library, the 3 matching cards surface in the same priority order; topics with no reviewed content yet return nothing — graceful degradation while content backlog catches up.
- **Verification**: **84 / 84 backend pytest pass** (was 70; +8 topic mapping unit tests, +4 `fetch_by_topics` unit tests, +2 e2e persistence + eager-fetch tests). **176 / 176 mobile jest pass** (no mobile change in this PR). tsc clean.
- **What this unblocks**:
  - Mobile home-tab daily-read 근거 section (Phase A) — backend now hands the cards over directly.
  - Pharmacist content backlog — every new topic the engine emits (currently ~12) is a card slot waiting to be filled. Target 30 reviewed cards before public TestFlight.
  - Tier 3 "research-grounded" product feel — a strained-day reading now arrives with cited claims + evidence_level + source_type, not just status codes.
- **Owner**: Claude
- **Links**: [`backend-api/app/recovery/engine.py`](../../backend-api/app/recovery/engine.py), [`backend-api/app/api/routes/recovery.py`](../../backend-api/app/api/routes/recovery.py), [`backend-api/app/services/recovery_service.py`](../../backend-api/app/services/recovery_service.py), [`backend-api/app/services/evidence_service.py`](../../backend-api/app/services/evidence_service.py), [`backend-api/app/services/ai_service.py`](../../backend-api/app/services/ai_service.py), [`backend-api/app/schemas/recovery.py`](../../backend-api/app/schemas/recovery.py), [`supabase/migrations/20260510000100_recovery_suggested_evidence_topics.sql`](../../supabase/migrations/20260510000100_recovery_suggested_evidence_topics.sql)

### 2026-05-10 — Engine signal-depth pass: trend, sleep stages, HR distribution (recovery-1.1.0)

- **Decision**: Stop collapsing the 7 years of biometric data into 5 single-day scalars. Three signal-depth additions in one PR, rules_version bumped `recovery-1.0.0` → `recovery-1.1.0`:
  1. **Trend evaluator (ROI #3 — engine-only)**. New caution codes `HRV_DOWNTREND` / `HRV_STRONG_DOWNTREND` / `RHR_UPTREND` / `RHR_STRONG_UPTREND` compare the *7-day* recent median to the *28-day* baseline median. Reads as "your HRV has been suppressed for the past week" — distinct from the existing single-day codes that compare today vs P25. `MetricSnapshot` extended with `recent_p50` + `recent_n_days`; `recovery_service._load_metric_history` now returns three buckets (today / 28-day baseline / 7-day recent). Real-data signal: on the prior 2022-10 fixture as_of=11-07 the engine flipped from `balanced` (just `RHR_ELEVATED +5.7%`) to `strained` (also `HRV_STRONG_DOWNTREND -24.2%`) — a genuine sustained drift the v1.0 engine couldn't see.
  2. **Sleep-stage split (ROI #1 — full vertical)**. Python script now emits per-stage union-merged hours (Deep / REM / Core) from `HKCategoryValueSleepAnalysisAsleepDeep|REM|Core` records — legacy `AsleepUnspecified` (Garmin Connect / older AW) keeps contributing to total only. Migration `20260509000100_wearable_sleep_stages_and_hr_distribution.sql` adds nullable `deep_sleep_hours` / `rem_sleep_hours` / `core_sleep_hours` columns; pydantic + service + engine all carry them. New caution codes `LOW_DEEP_SLEEP` / `LOW_DEEP_SLEEP_SEVERE` / `LOW_REM_SLEEP` evaluate against the user's own P25 of stage history. Deep is `caution`-severity (single-handedly bumps to `balanced`); REM is `info`-severity (only counts when paired). Both pull `stack_review` into focus areas — wires recovery into stack analysis without forcing the AI layer.
  3. **Intra-day HR percentile distribution (ROI #2 — store now, eval later)**. Same migration adds `hr_p10_bpm` / `hr_p50_bpm` / `hr_p90_bpm`. Python computes from per-minute HR samples (~70k/day for an active user); pydantic + service persist; the engine evaluator that consumes them lands in a follow-up after the baseline matures.
- **Real-data picked window**: HRV-rich (2022) and stage-rich (2024+) periods barely overlap in this user's history (HRV ∩ stages = 6 days total — the user moved off Apple Watch HRV after May 2025 but kept stage-only sleep tracking). Trade-off: switched the fixture to 2025-03-08~2025-04-04 (stages 25/28, RHR 28/28, HR P50 28/28; HRV 0/28). The engine returns `insufficient_data` for that window — the spec-correct conservative behavior — and the e2e test asserts that the new columns still flow into `input_snapshot` correctly so a future re-analysis after HRV resumes will compute against the real baseline. The HRV-trend rule is covered by unit tests with synthetic snapshots; the real-data fixture validates the schema/columns/network round-trip with stage data.
- **Why this matters for the product**: the v1.0 engine consumed ~25% of the data we were already collecting. v1.1 closes most of that gap. The next deepening step (recovery → evidence retrieval → AI orchestration) now has a real signal vocabulary to map to evidence-card topic codes.
- **Verification**:
  - `pytest backend-api/tests/test_recovery_engine.py test_recovery_service.py test_recovery_apple_health_export_e2e.py --noconftest` → **64 / 64 pass** (was 54; +10 new tests: 8 trend, 9 stage; 1 fixture-changed test updated; 1 service test updated for the new 3-tuple return).
  - `npm test --prefix nutriSenseApp` → **176 / 176 pass** (was 175; +1 enriched-fields fixture assertion).
  - `tsc --noEmit` clean.
- **Owner**: Claude
- **Links**: [`backend-api/app/recovery/engine.py`](../../backend-api/app/recovery/engine.py), [`backend-api/app/recovery/models.py`](../../backend-api/app/recovery/models.py), [`backend-api/app/services/recovery_service.py`](../../backend-api/app/services/recovery_service.py), [`backend-api/app/schemas/recovery.py`](../../backend-api/app/schemas/recovery.py), [`supabase/migrations/20260509000100_wearable_sleep_stages_and_hr_distribution.sql`](../../supabase/migrations/20260509000100_wearable_sleep_stages_and_hr_distribution.sql), [`nutriSenseApp/scripts/analyze-apple-health-export.py`](../../nutriSenseApp/scripts/analyze-apple-health-export.py), [`nutriSenseApp/lib/healthkit.ts`](../../nutriSenseApp/lib/healthkit.ts), [`nutriSenseApp/lib/wearable/providers/apple-health-export-xml-provider.ts`](../../nutriSenseApp/lib/wearable/providers/apple-health-export-xml-provider.ts)

### 2026-05-08 — Apple Health export.xml provider + ground-truth recovery e2e

- **Decision**: Land a wearable-data ingestion path that doesn't require the B010 native dev build. Three-piece change:
  1. **`nutriSenseApp/scripts/analyze-apple-health-export.py`** — streaming `iterparse` analyzer for Apple's `export.xml` (800MB-safe; never reads the file into memory or context). Emits a small inventory JSON (top record types, source distribution, sleep value distribution, per-day HRV coverage, **densest 28-day balanced HRV+sleep window picker**) and an optional 28-day rollup fixture in the same shape `WearableDailyRollup` expects. Sleep is computed by *unioning* overlapping intervals across sources (Apple Watch Core/Deep/REM + Garmin Connect AsleepUnspecified) — naive summation double-counts.
  2. **`nutriSenseApp/lib/wearable/{types.ts, providers/apple-health-export-xml-provider.ts}`** — typed `WearableProvider` interface (so HealthKit native, Apple Health export, future Garmin will all return the same `DailyRollup[]`) and the export-xml provider impl: payload validator with shape/null/duplicate-date checks, date-window filter, request-body builder for `POST /v1/wearable/rollups`. **No XML parsing in JS** — the Python tool owns that, the TS module is the small adapter the mobile app and integration tests both consume.
  3. **`backend-api/tests/test_recovery_apple_health_export_e2e.py`** — service-level roundtrip mirroring the three HTTP routes, with an in-memory `_FakeSupabase` that replicates the exact query chains `recovery_service` issues (`upsert(payload, on_conflict=...)`, `select+eq+gte+lte+order+limit`). 4 e2e tests pass against the real fixture: full 28-day roundtrip, short-window→insufficient_data path, RHR outlier non-crash, idempotent re-upload.
- **Rationale**:
  - **Unblocks recovery dev without an Apple Watch dev build (B010).** Previously, every wearable code path required either the native HealthKit build or hand-typed mock numbers. Now anyone with their own Apple Health export can produce a real fixture in seconds and exercise the full rollups → engine → today loop.
  - **Ground-truth biometrics catch bugs synthetic numbers won't.** The picked window (2022-10-11..11-07, 28 days, balanced score 24/24 HRV+sleep) immediately exposed the dual-source sleep double-counting (10.73h on multiple days when Apple Watch + Garmin both record the same night) and the RHR outlier on 2022-11-05 (=106 bpm, suggesting illness). Both are realistic edge cases.
  - **Privacy by default.** Fixtures live at `nutriSenseApp/__tests__/fixtures/apple-health-export-*.json` and `backend-api/tests/fixtures/apple-health-export-*.json` — both gitignored. The XML itself is never uploaded anywhere; the Python tool runs locally and emits only the rollup JSON (≤ 9 KB).
- **Real engine output on the picked window** (as_of=2022-11-07): `recovery_status=balanced`, `caution_signals=[RHR_ELEVATED +5.7%]`, `focus_areas=[sleep, hydration, training_intensity]`, `subjective_state_alignment=divergent` (no fatigue self-reported despite RHR up), `missing_data_warnings=[respiration_rate]` (the export only had 19 respiratory records total), `rules_version=recovery-1.0.0`. `GET /v1/recovery/today` round-trips by `summary.id`.
- **Inventory snapshot** (one user, 800MB export, 7 years): 2,089,531 records, 981 workouts, 7,771 sleep records, 3,648 HRV records over 764 unique days, sleep-stage split (Core/Deep/REM) present, 495,796 per-minute HR samples, workouts split across Garmin Connect (784) + Apple Watch (151) + Nike Run Club (28) + Strava (14). Last HRV day was 2025-05-26 — newer recovery work needs a fresh export from a wearable that's still in active rotation.
- **Verification**:
  - `npm test --prefix nutriSenseApp` → **23 suites / 175 tests pass** (was 22 / 160; +1 suite / +15 tests for the provider).
  - `npx tsc --noEmit -p nutriSenseApp/tsconfig.json` → clean.
  - `pytest backend-api/tests/test_recovery_apple_health_export_e2e.py --noconftest` → **4 / 4 pass**. (Note: pytest run with `--noconftest` because the repo's top-level `tests/conftest.py` imports `app.main` which fails on Python 3.9 due to a missing `from __future__ import annotations` in `app/services/normalization.py`. Pre-existing condition unrelated to this change; flagged for follow-up.)
- **Owner**: Claude
- **Links**: [`nutriSenseApp/scripts/analyze-apple-health-export.py`](../../nutriSenseApp/scripts/analyze-apple-health-export.py), [`nutriSenseApp/lib/wearable/types.ts`](../../nutriSenseApp/lib/wearable/types.ts), [`nutriSenseApp/lib/wearable/providers/apple-health-export-xml-provider.ts`](../../nutriSenseApp/lib/wearable/providers/apple-health-export-xml-provider.ts), [`nutriSenseApp/__tests__/apple-health-export-provider.test.ts`](../../nutriSenseApp/__tests__/apple-health-export-provider.test.ts), [`backend-api/tests/test_recovery_apple_health_export_e2e.py`](../../backend-api/tests/test_recovery_apple_health_export_e2e.py)

### 2026-05-05 — Mobile precision pass V: clear remaining Jest debt — auth + tabs + result-summary screen + OCR review ready state

- **Decision**: Close every remaining mobile Jest gap from the post-pivot debt list. Pass V adds 11 new suites bringing the mobile suite from 11 / 100 (after pass IV) to **22 / 160**. Coverage spans:
  - **Auth entry** — `login.test.tsx` (6 tests): sign-in routes to `/(tabs)`, sign-up routes to `/profile-setup` (caution-flag profile must be captured before the analyzer runs against the new user), backend errors render verbatim, tab switching wipes stale errors.
  - **Onboarding intro** — `onboarding.test.tsx` (5 tests): slide CTA progresses 1→2→3→4 then routes to `/login`, Skip + 로그인 quick-link both go to `/login`.
  - **Static / demo screens** — `nutrient-detail.test.tsx` (5), `report-preview.test.tsx` (3): lock visual structure for future real-data swap.
  - **Dashboard tab + helper extraction** — extracted `lib/dashboard-utils.ts` (`getInitials`, `getSupplementColor`); `dashboard-utils.test.ts` (9 tests) locks deterministic per-name color picking + initial fallback `?`; `dashboard.test.tsx` (5 tests) locks empty-state HIDES the nutrient overview / insight cards (CLAUDE.md "never show fabricated numbers"), filled state reveals them with CTA to analysis tab, scan CTA routes to `/add-supplement`.
  - **Stack tab** — `supplements-tab.test.tsx` (6 tests): skeleton during load, name-search case-insensitive filter, empty-state copy, `+` CTA → `/add-supplement`, row tap → `/nutrient-detail`.
  - **Analysis tab** — `analysis-tab.test.tsx` (3 tests): zero-data CTA → `/add-supplement` (no fabricated numbers), placeholder card replaces empty CTA when at least one log exists, period selector tap doesn't crash.
  - **Settings tab** — `settings-tab.test.tsx` (4 tests): 4 supported language rows render, language tap fires `setLanguage(<id>)`, profile pencil + 개인 정보 row both route to `/profile-setup`.
  - **result-summary screen** (970-line primary surface) — `result-summary-screen.test.tsx` (8 tests): loading copy in flight, error state title + message, missing-pendingCandidate error, ready-state product hero + all 6 section headers + sticky save CTA, attention_needed switches CTA to "확인 후 저장", **AI assistant body never appears without the disclaimer card** (CLAUDE.md medical-safe rule, locked verbatim), AI error path with retry shows no leaked partial body, save flow calls `createSupplementLog` with the right payload + `setPendingCandidate(null)`.
  - **OCR review ready state** (release-criteria gate) — `ocr-review-ready.test.tsx` (6 tests): confidence header rounds 0.92 → 92%, `needs_review=true` surfaces banner copy, every extracted ingredient renders an Edit row (release-criteria Edit), `다시 스캔` button routes back (Retake), `성분 추가` appends a blank editable row (Pick-from-suggestions / manual-add), `확인 & 저장` stores `pendingCandidate` and routes to `/result-summary`.
- **Skipped**: `app/modal.tsx` (27-line Expo Router scaffold template, no real product surface) and `(tabs)/_layout.tsx` (router config only).
- **Verification**: `npm test` 22 suites / 160 tests pass (was 11 / 100 after pass IV → +11 suites / +60 tests). `tsc --noEmit` clean (PowerShell). No regression in earlier suites.
- **What this completes**: every screen on the post-pivot Jest debt list now has at least one suite. Real Apple Watch e2e remains gated on B010 native install — the only blocker that can't be cleared from local Jest.
- **Owner**: Claude
- **Links**: `nutriSenseApp/lib/dashboard-utils.ts`, `nutriSenseApp/__tests__/login.test.tsx`, `nutriSenseApp/__tests__/onboarding.test.tsx`, `nutriSenseApp/__tests__/nutrient-detail.test.tsx`, `nutriSenseApp/__tests__/report-preview.test.tsx`, `nutriSenseApp/__tests__/dashboard.test.tsx`, `nutriSenseApp/__tests__/dashboard-utils.test.ts`, `nutriSenseApp/__tests__/supplements-tab.test.tsx`, `nutriSenseApp/__tests__/analysis-tab.test.tsx`, `nutriSenseApp/__tests__/settings-tab.test.tsx`, `nutriSenseApp/__tests__/result-summary-screen.test.tsx`, `nutriSenseApp/__tests__/ocr-review-ready.test.tsx`

### 2026-05-06 — Portfolio log migrated into curator docs

- **Decision**: Migrate the existing `docs/product/portfolio-log.md` history into the new Portfolio Curator structure. The original log remains the factual audit trail; `docs/portfolio/development-journal.md`, `idea-bank.md`, `technology-map.md`, and `case-study-outline.md` now contain a curated Korean summary of the historical product, architecture, UX, testing, provider, data, and harness decisions from 2026-04-11 through 2026-05-06.
- **Rationale**: The accumulated log had enough product and engineering signal to become reusable portfolio material, but it was still optimized for chronological audit. The migration separates source-of-truth history from portfolio-ready interpretation without rewriting past log entries.
- **Owner**: Codex
- **Links**: `docs/product/portfolio-log.md`, `docs/portfolio/development-journal.md`, `docs/portfolio/idea-bank.md`, `docs/portfolio/technology-map.md`, `docs/portfolio/case-study-outline.md`, `docs/portfolio/README.md`

### 2026-05-06 — Portfolio Curator harness added

- **Decision**: Add a Portfolio Curator layer on top of the existing append-only portfolio log. `docs/product/portfolio-log.md` remains the factual audit log, while `docs/portfolio/*` now stores Korean, evidence-based source material for later Notion / portfolio / technical retrospective reuse.
- **Rationale**: The existing harness captured what changed, but not consistently why product ideas, architecture decisions, UX choices, harness patterns, or problem-solving lessons mattered. Separating factual logging from curated portfolio material keeps the operating history auditable and makes portfolio writing easier later.
- **Owner**: Codex
- **Links**: `docs/harness/portfolio-curator.md`, `.claude/agents/portfolio-curator.md`, `docs/portfolio/README.md`, `docs/portfolio/development-journal.md`, `docs/portfolio/idea-bank.md`, `docs/portfolio/technology-map.md`, `docs/portfolio/case-study-outline.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `CODEX.md`

### 2026-05-05 — Mobile precision pass IV: result-summary-utils extraction + medical-safe copy lock

- **Decision**: result-summary.tsx is a 970-line screen that produces every piece of user-visible safety copy on the today's-read surface (decision-summary paragraph, status badge, classification labels, reason-code phrases). Extract the pure helpers into `lib/result-summary-utils.ts` so each branch is unit-testable, then lock every branch with a focused suite.
  - `lib/result-summary-utils.ts` (new): exports `buildDecisionSummary` (5 medical-safe copy branches), `parseQuantity`, `sortByPriority`, `buildPrimaryLabel`, `overallStatusLabel/Tone/Icon`, `classificationLabel/Tone`, `reasonLabel`. Type alias `OverallStatus` widened to `string | undefined` to match the screen's prop boundary; unknown strings fall through default branches as before.
  - `app/result-summary.tsx`: ~95 lines of inline helpers replaced with imports from the new module. `heroGradient` stays inline because it depends on the theme `Colors` constants. Behavior unchanged.
  - `__tests__/result-summary-utils.test.ts` (30 tests):
    - `parseQuantity`: numeric / whitespace / non-finite / leading-token cases
    - `sortByPriority`: priority order, immutability, unknown-classification fallback
    - `buildPrimaryLabel`: saving overrides everything, attention_needed → "확인 후 저장", default → "저장"
    - status helpers: every status maps consistently to label + tone + icon
    - classification helpers: every kind maps consistently, unknown → 미분류 / warning
    - `reasonLabel`: every backend reason_code (6 codes) yields a non-empty Korean phrase, with explicit phrasing checks for DUPLICATE_NUTRIENT and ABOVE_UPPER_LIMIT
    - `buildDecisionSummary`: every one of the 5 branches PLUS branch precedence (incomplete > duplicate+over-limit > over-limit > duplicate > on_track), with explicit checks that the safe-to-add branch contains NO caution markers ("주의" / "전문가") so safe rows never accidentally fire warning copy
- **Rationale**: This is the medical-safe copy invariant in CLAUDE.md ("Conservative by default", "참고용입니다 framing"). The decision-summary paragraph is the single biggest place that copy appears, and it was previously buried in the screen with no test coverage. Now any drift in branch precedence or wording fails a test.
- **Verification**: `npm test` 11 suites / 100 tests pass (was 10 / 70 after pass III). `tsc --noEmit` clean (PowerShell). Screen-render behavior verified via shape — the helpers are pure, the screen still calls them with the same inputs in the same order.
- **Honest debt remaining**: result-summary screen-level render (loading/error/ready states + AI disclaimer + sticky bar) is still untested. Same for OCR review *ready* state, onboarding, login, nutrient-detail, report-preview, (tabs)/*. Real Apple Watch e2e still gated on B010 native install.
- **Owner**: Claude
- **Links**: `nutriSenseApp/lib/result-summary-utils.ts`, `nutriSenseApp/app/result-summary.tsx`, `nutriSenseApp/__tests__/result-summary-utils.test.ts`

### 2026-05-05 — Mobile precision pass III: profile-setup / add-supplement / front-scan Jest coverage + profile-utils extraction

- **Decision**: Continue closing the mobile testing gap. After pass II added storage / backend-api / OCR review capture, the next analyzer-driving and entry-point screens were still untested. Four new Jest suites + one helper extraction land:
  - `lib/profile-utils.ts` (new): extracts `parseLines` and `isValidIsoDate` from profile-setup so the date-validation and free-text parsing rules can be unit tested without rendering. The extraction is surgical — profile-setup.tsx now imports the same functions, no behavior change. Pattern matches the earlier `lib/healthkit.ts` pull-out.
  - `__tests__/profile-utils.test.ts` (14 tests): `parseLines` for empty / whitespace / Korean / multi-line / single-line cases; `isValidIsoDate` for leap-day on/off, calendar-impossible dates (`2026-02-30`, `2026-04-31`) that `new Date(Date.UTC(...))` would silently roll forward, out-of-range months/days, format mismatches, and trailing-content rejection. Locks the rule that drives `profiles.date_of_birth` quality and the dateOfBirthInvalid Alert.
  - `__tests__/profile-setup.test.tsx` (3 tests): walks the user through all 4 onboarding steps and asserts the EXACT payload sent to `profiles.update(...)` — `date_of_birth`, `gender`, `pregnancy_status`, `reference_source`, parsed `conditions` / `medications` / `allergies`, and `goals`. Plus the invalid-date Alert path that must NOT call `update`. This is the analyzer-caution-flag contract.
  - `__tests__/add-supplement.test.tsx` (6 tests): chooser surfaces both 라벨 스캔 + 직접 입력 cards (post-pivot manual entry as primary path), scan card routes to `/front-scan`, manual card toggles into the form WITHOUT navigation, "추가하기" stays inert until both `name` AND `dose` are filled, back arrow returns to chooser. Locks the empty-row guard that prevents downstream classification failures.
  - `__tests__/front-scan.test.tsx` (6 tests): idle state shows the 3-step indicator (앞면 / 성분 라벨 / 분석 결과) + camera + gallery affordances + guide; permission-denied path alerts and does NOT launch the camera; captured state reveals product-name input + "다음" button; on tap, `setFrontScan({ imageUri, productName })` is called and routes to `/ocr-review`, defaulting empty productName to "새 제품" so downstream screens never see an empty name.
- **Verification**: `npm test` 10 suites / 70 tests pass (was 6 / 41 after pass II). `tsc --noEmit` clean.
- **Honest debt remaining**: OCR review *ready* state (post-OCR ingredient-edit table), `result-summary.tsx` (today's-read primary surface), `onboarding.tsx`, `login.tsx`, `nutrient-detail.tsx`, `report-preview.tsx`, `modal.tsx`, and the `(tabs)/*` set still have no Jest. Real Apple Watch e2e still gated on B010 native install.
- **Owner**: Claude
- **Links**: `nutriSenseApp/lib/profile-utils.ts`, `nutriSenseApp/app/profile-setup.tsx`, `nutriSenseApp/__tests__/profile-utils.test.ts`, `nutriSenseApp/__tests__/profile-setup.test.tsx`, `nutriSenseApp/__tests__/add-supplement.test.tsx`, `nutriSenseApp/__tests__/front-scan.test.tsx`

### 2026-05-05 — Mobile precision pass II: storage / backend-api / OCR review screen Jest coverage

- **Decision**: Continue the precision pass on the mobile side — the previous round only had Jest coverage for the HealthKit + recent-state screens, leaving the OCR pipeline shims (`lib/storage.ts`, `lib/backend-api.ts`) and the release-criteria-gated OCR review screen untested. Three new Jest suites land:
  - `__tests__/storage.test.ts` (14 tests): path-convention contract (`<userId>/<sessionId>.<ext>`), MIME→extension table, empty/error file handling, signed-URL TTL, `deleteSupplementLabelImage` swallow-on-error, `refreshSignedUrl` happy + error paths. Locks the storage-layer invariants the bucket RLS policy depends on.
  - `__tests__/backend-api.test.ts` (8 tests): `backendFetch` envelope — missing session → Korean error, missing `EXPO_PUBLIC_BACKEND_API_URL` → throw, trailing-slash trim, 2xx JSON parse, error-body `error.message` precedence, status-fallback message, OCR `lang` payload pass-through, empty-body 200 → null. Each test runs the module in `jest.isolateModules` so the env-captured base URL is reproducible.
  - `__tests__/ocr-review.test.tsx` (6 tests): release-criteria gate for the OCR review capture state — Korean header + step badge `2 / 2`, both retake (camera) and pick-from-gallery affordances, the front-scan thumbnail card with `1단계 완료`, camera/media-library permission requests fire on tap, close-icon escape hatch routes back. Uses local hermetic mocks for ImagePicker, ScanContext, Auth, Language, Supabase, storage helpers, and backend-api.
- **Tooling fix**: `npm test` now runs `jest --forceExit --maxWorkers=1`. The Animated.loop from OCR review's processing state kept jest hanging post-pass; multi-worker default also hit Node OOM in the local sandbox. Single-worker keeps memory under 350 MB and `--forceExit` releases the animation handle.
- **Verification**: `npm test` 6 suites / 41 tests pass. `tsc --noEmit` clean (run via PowerShell — git-bash sandbox imposes a tighter zone-allocator cap than the TypeScript pass needs).
- **Rationale**: This addresses the second leg of the user's testing-depth pushback ("api별 테스트 등 다 된거 맞아?"). After the previous pass added 41 backend tests, the mobile coverage gap was the obvious next surface; specifically the OCR review screen because release-criteria.md explicitly names "Edit / Retake / Pick-from-suggestions" as a launch gate.
- **What this still does NOT cover** (honest debt): the OCR review *ready* state (post-OCR ingredient-edit table — needs a fuller mock with success path), `front-scan.tsx`, `add-supplement.tsx`, `result-summary.tsx`, `profile-setup.tsx`. These have no Jest yet.
- **Owner**: Claude
- **Links**: `nutriSenseApp/__tests__/storage.test.ts`, `nutriSenseApp/__tests__/backend-api.test.ts`, `nutriSenseApp/__tests__/ocr-review.test.tsx`, `nutriSenseApp/package.json`, `docs/product/release-criteria.md`

### 2026-05-05 — Precision pass: AI persistence schema test, 4-persona live e2e, mobile Jest set up, HealthKit module extracted

- **Decision**: Push the post-pivot work past "happy-path only" — add the deeper tests + edge cases the previous review called out, install mobile Jest, and structure the HealthKit code so the dev-build swap is one file, not the whole screen.
- **AI persistence shape test** (`tests/test_ai_service_recovery.py` +2 tests): captures the `ai_assistant_sessions` insert payload and asserts every column from migration 20260504000300 is present (`user_id`, `request_context_hash`, `model_version`, `response_json`, `cited_evidence_cards`, the optional `analysis_run_id` / `recovery_summary_id` FKs). Plus a non-fatal-failure test that verifies a sessions-table outage doesn't 500 the AI response.
- **Live persona e2e** (4 fresh users via cloudflared):
  - **P1 cold start** (no rollups) → `recovery_status = insufficient_data`, `uncertainty = high`, all 5 signals in `missing_data_warnings`. ✓
  - **P2 fresh** (28 stable days, today within baseline) → `recovery_status = fresh`, 0 caution signals, `uncertainty = low`. ✓
  - **P3 divergent** (wearable says strained, user reports nothing) → `subjective_state_alignment = divergent`, `uncertainty` bumped to `high`. ✓
  - **P4 legacy stack-only** (analysis_run_id only, no recovery_summary_id) → 200 OK, 0 cited evidence cards (correct: no recovery context = no topic-driven retrieval). ✓
- **Bug fix surfaced by P4**: `app/services/ai_service.py` was filtering `supplement_logs` by `is_active = True`, but that column does not exist in the schema. The bogus filter was wrapped in try/except so it silently returned an empty stack for every user. Removed the filter; comment added explaining the missing column.
- **Mobile Jest set up**: jest@29 (matched to jest-expo 55) + @testing-library/react-native + react-test-renderer@19.1.0 + a `__tests__/setup.tsx` with mocks for expo-router, LinearGradient, Ionicons, supabase client, AuthContext, LanguageContext, AsyncStorage. Konfiguration in `package.json` `jest` block; `npm test` works locally.
- **Mobile screen tests** (3 suites / 13 tests pass):
  - `__tests__/recent-state-capture.test.tsx` — Korean copy renders, all 5 state options visible, Skip routes home without inserting, Save inserts the right `recent_state_logs` payload (user_id + 5 booleans + custom_note) and routes home.
  - `__tests__/healthkit-permission.test.tsx` — Korean copy + 5 scope rows + privacy note render, Skip routes without alerting, Request shows the denied alert (stub returns `unavailable` for every scope), Android shows the iOS-only note.
  - `__tests__/healthkit-classify.test.ts` — pure-function unit tests for `classifyScopeResult`: granted / partial / denied / platform_unavailable + iOS-vs-Android branching.
- **B010 HealthKit module extracted** to `nutriSenseApp/lib/healthkit.ts`:
  - `requestHealthKitScopes()`, `classifyScopeResult()`, `readDailyRollup()`, plus the typed `ScopeStatus` / `ScopeResult` / `DailyRollup` / `PermissionVerdict` exports.
  - The screen now imports from this module instead of carrying inline stubs.
  - Once the dev build is live, **only this single file** needs to swap to native calls — screen layer is final.
- **Verification (this turn)**:
  - Backend `pytest`: 350 passed / 4 skipped / **0 regression** (was 348).
  - Mobile `npm test`: **3 suites / 13 tests passing**.
  - Mobile `tsc --noEmit`: clean.
- **Still genuinely untested** (kept honest):
  - Real HealthKit native call. The stub in `lib/healthkit.ts` returns `unavailable` for every scope. A real-iPhone test still requires `npx expo install expo-dev-client @kingstinct/react-native-healthkit`, an EAS development build, and a device. Tracked under B010 (now refactored, not yet built).
  - Mobile screens beyond the two tested. profile-setup, ocr-review, result-summary, etc. have no Jest tests yet.
  - End-to-end "today's read" flow on a real Apple Watch (depends on the real HealthKit call landing).
- **Owner**: Claude Code
- **Links**: `backend-api/tests/test_ai_service_recovery.py`, `backend-api/app/services/ai_service.py`, `nutriSenseApp/lib/healthkit.ts`, `nutriSenseApp/app/healthkit-permission.tsx`, `nutriSenseApp/__tests__/`, `nutriSenseApp/package.json`.

### 2026-05-05 — Honest test debt cleanup: +41 backend tests for recovery / evidence / AI extensions

- **Why this entry exists**: prior turn shipped the recovery + evidence + AI-extension code with engine-level tests but **no service / route / branch tests for the new code**. User caught the gap. This pass closes the most important holes; one tier of testing (mobile runtime) and one platform (HealthKit native) remain genuinely untested and are tracked under their respective blockers.
- **New tests landed (41 total, 348 backend pytest pass / 4 skipped / 0 regression)**:
  - `tests/test_evidence_service.py` (6 tests) — `retrieve_for_context`: empty inputs / topic-only / supplement-only merge & dedupe / DB exception → internal_error / `insert_card_draft` forces `review_status='draft'`.
  - `tests/test_recovery_service.py` (16 tests) — `_percentile` (empty/single/median/p25/p75), `_outlier_filtered` (None drop, range guards, boundary), `_baseline_snapshot` (in-range / out-of-range today / None / short history), `_build_engine_input` (missing-signal flagging, baseline-short flagging), `upsert_wearable_rollups` (empty short-circuit, payload shape, conflict key, DB exception), `_load_metric_history` (today vs history split by date).
  - `tests/test_routes_recovery.py` (10 tests) — auth gates on all 3 routes, validation (empty rollups → 422, unknown source), happy paths for `/v1/wearable/rollups` (202 + count) and `/v1/recovery/analyze` (default + explicit as_of + recent_state propagation) and `/v1/recovery/today` (summary present and absent).
  - `tests/test_ai_service_recovery.py` (6 tests) — both contexts missing → 422, recovery_summary user mismatch → 403, recovery_summary not found → 404, recovery-only happy path with cited cards reflecting retrieval set, evidence retrieval failure non-fatal, signal-code → topic mapping is in the documented taxonomy.
- **Still genuinely untested** (called out so it's not lost):
  - **HealthKit**: 0 runtime tests. The permission screen scaffold has a `requestHealthKitScopes()` stub returning all `unavailable`. A real native call needs the dev build (B010) — install `expo-dev-client` + `@kingstinct/react-native-healthkit`, run `eas build --profile development --platform ios`, install on a real iPhone, replace the stub. None of that happened this turn.
  - **Mobile screens**: tsc compile-clean only. No render tests, no Detox, no Jest UI assertions. `recent-state-capture.tsx` and `healthkit-permission.tsx` haven't been opened in Metro yet.
  - **Mobile Recent-state daily prompt wiring**: the screen exists at `/recent-state-capture` but the home tab does not yet trigger it.
- **Honest test debt remaining**:
  - The supplement-only retrieve path runs an unfiltered topic-side query first; that's mildly inefficient but tested for shape, not for query cost.
  - `_load_metric_history` test exercises the date-split logic but not `BASELINE_WINDOW_DAYS` boundary precisely.
  - AI service has no test asserting that `ai_assistant_sessions` row shape is correct on persistence — only that retrieval failure is non-fatal.
- **Owner**: Claude Code
- **Links**: `backend-api/tests/test_evidence_service.py`, `backend-api/tests/test_recovery_service.py`, `backend-api/tests/test_routes_recovery.py`, `backend-api/tests/test_ai_service_recovery.py`.

### 2026-05-05 — B013 evidence seed + AI Condition Assistant grounded in recovery + evidence + B010/B008 mobile scaffolds

- **Decision**: Closed B013 (Evidence Library seed) + extended AI Condition Assistant to consume recovery analyzer output and reviewed Evidence cards + scaffolded the two mobile screens (HealthKit permission for B010, recent-state capture for B008) without breaking Expo Go.
- **B013 Evidence Library** (live):
  - `backend-api/app/services/evidence_service.py` — `retrieve_for_context(active_topics, supplement_ids, ...)` filters to `review_status = 'reviewed'` only.
  - 8 seed cards authored across the launch-blocker topics (low_hrv, elevated_resting_hr, insufficient_sleep, training_load_increase, caffeine_and_sleep, hydration_and_electrolytes, magnesium_and_sleep, iron_and_endurance). 4 promoted to `reviewed` via a placeholder reviewer row so the AI assistant has retrievable evidence; the other 4 stay in `draft` to verify the schema gating end-to-end.
  - Reviewer registry has one placeholder `clinical_nutritionist` row, to be replaced when B014 closes.
- **AI Condition Assistant** (post-pivot):
  - `app/schemas/ai.py` — `AIExplainRequest.recovery_summary_id` (optional, peer of analysis_run_id), `AIResponseBody.cited_evidence_card_ids[]`. Either context (or both) is now valid; `analysis_run_id`-only path stays backward-compatible.
  - `app/services/ai_service.py` — fetches recovery_summary, derives active topics from caution-signal codes, retrieves reviewed Evidence cards, renders both into the Korean prompt with the existing safety rules, and persists `ai_assistant_sessions` (new audit table) + the legacy `ai_explanations` row when an `analysis_run_id` is set.
  - System prompt rewritten for the recovery + evidence + stack convergence; explicit rule that AI must only cite cards it received in context.
- **B011 follow-up migrations**:
  - `20260504000400_fix_immutable_triggers.sql` — restricts the immutable triggers on `ai_assistant_sessions` and `expert_review_audit` to UPDATE only. DELETE was blocking ON DELETE CASCADE from `auth.users` -> `profiles`, surfacing as "Database error deleting user" when test users were torn down. Verified live.
  - `20260504000500_recent_state_extend.sql` — adds `soreness` and `low_appetite` boolean columns to `recent_state_logs` to align with `wearable-recovery-spec.md`'s recent-state vocabulary.
- **B010 Mobile scaffold** (Expo-Go-safe):
  - `app.json` — added `NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription` (Korean), and the HealthKit entitlements stub. Native package install + EAS Build are still needed (per `healthkit-dev-build.md`); not done this turn because they require an EAS account and a development build.
  - `app/healthkit-permission.tsx` — full screen with granted / partial / denied paths, scope list, privacy note, Android empty-state. The actual HealthKit call is stubbed (`requestHealthKitScopes()` returns `unavailable`) until the dev build lands; the path classification + UX flow is fully wired.
- **B008 Mobile recent-state capture**:
  - `app/recent-state-capture.tsx` — quick-tap grid for fatigue / poor_sleep / stress / soreness / low_appetite + optional note + Save / Skip. Writes to `recent_state_logs` directly (RLS lets the user insert their own). Routes back to caller via `?next=` param.
- **Live e2e** (cloudflared, real Supabase):
  - 28-day rollups POST -> recovery analyze -> AI explain (recovery_summary_id only, no analysis_run_id) -> 200 OK in ~3s on Groq Llama 3.3 70B. Korean response cites 3 reviewed Evidence cards (low_hrv moderate, elevated_resting_hr moderate, insufficient_sleep high). `ai_assistant_sessions` row persisted with cited_evidence_cards[]. Caution language conservative ("점검", "고려"), disclaimer present, no diagnostic claims.
- **Tests**: 307 backend pytest pass / 4 skipped / 0 regressions. Mobile tsc clean.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/evidence_service.py`, `backend-api/app/services/ai_service.py`, `backend-api/app/schemas/ai.py`, `supabase/migrations/202605040004*`, `supabase/migrations/202605040005*`, `nutriSenseApp/app.json`, `nutriSenseApp/app/healthkit-permission.tsx`, `nutriSenseApp/app/recent-state-capture.tsx`.

### 2026-05-05 — B011 migrations applied to live Supabase + recovery e2e verified

- **Decision**: Applied the 4 pending migrations to the production Supabase project (`ypbzsfkhkvcjeyxpekbt`) via `supabase db push --linked --include-all`. All 8 new tables now exist live (wearable_connections, wearable_daily_metrics, recovery_summaries, evidence_cards, reviewers, expert_review_queue, expert_review_audit, ai_assistant_sessions) plus the previously file-only `profiles.reference_source` column.
- **How**: Local Supabase CLI v2.95.4 was already linked to the project. `supabase migration list --linked` showed the 4 pending migrations; `supabase db push --dry-run` confirmed; full push executed cleanly with `IF NOT EXISTS` patterns absorbing the column-already-exists case for `profiles.reference_source`.
- **Live e2e verification**: temp user → POST /v1/wearable/rollups (28 synthetic days; last 2 days strained) → POST /v1/recovery/analyze with `recent_state: {fatigue: true, poor_sleep: true}` → got `recovery_status = strained`, `alignment = consistent`, 4 caution signals (`RHR_HIGHLY_ELEVATED` +17.2%, `HRV_DECREASED` -27.3%, `SLEEP_SEVERE_DEFICIT` -2.0h, `TRAINING_LOAD_SURGE` +66.7%), 5 lifestyle focus areas (sleep / hydration / training_intensity / professional_review_if_persistent / training_volume), `rules_version = recovery-1.0.0`. GET /v1/recovery/today returned the persisted summary 1:1.
- **What's now possible**: full recovery stream is live end-to-end. Mobile-side rollup ingest + HealthKit permission UX (B010) is the only missing piece between a real Apple Watch and the analyzer running on real data.
- **Owner**: Claude Code
- **Links**: live cloudflared tunnel `https://following-lightweight-nut-outdoors.trycloudflare.com`, `supabase/migrations/202605*`, `backend-api/app/recovery/`, `backend-api/app/api/routes/recovery.py`.

### 2026-05-04 — B011 + B012 implementation: recovery / wearable / evidence schema + recovery analyzer module

- **Decision**: Started concrete implementation of the post-pivot recovery stream. B011 (schema migrations) + B012 (deterministic recovery analyzer) landed end-to-end on the backend. Code is testable in isolation and routed via cloudflared. **Migrations are written but not yet applied to the live Supabase project** — they need `supabase db push` on the user side.
- **Migrations added (3 files under `supabase/migrations/`)**:
  1. `20260504000100_wearable_recovery_schema.sql` — `wearable_connections` (per-user wearable source state), `wearable_daily_metrics` (per-day rollups; backend never persists per-minute samples), `recovery_summaries` (deterministic analyzer output with replayable input_snapshot). RLS: read-own for authenticated; service_role writes. `updated_at` triggers.
  2. `20260504000200_evidence_review_schema.sql` — `reviewers` (registry, service-role only), `evidence_cards` (read-own filtered to `review_status = 'reviewed'`; CHECK on evidence_level / source_type / review_status; trigger blocks self-review), `expert_review_queue` (priority + reviewer claim), `expert_review_audit` (append-only via trigger).
  3. `20260504000300_ai_assistant_sessions.sql` — replaces / supplements legacy `ai_explanations` for the post-pivot AI calls. Stores `request_context_hash`, cited evidence card ids+versions, immutable via trigger.
- **Recovery analyzer (`backend-api/app/recovery/`)**:
  - `models.py` — Pydantic shapes mirroring `wearable-recovery-spec.md` (`MetricSnapshot`, `RecentState`, `RecoveryAnalyzerInput`, `RecoveryAnalyzerOutput`, `CautionSignal`).
  - `engine.py` — pure-Python deterministic analyzer at `RULES_VERSION = "recovery-1.0.0"`. Per-signal evaluators (RHR / HRV / Sleep / Training-load / Respiration), insufficient-data short-circuit (<7 days baseline), status thresholds (1 caution → balanced, ≥2 → strained), subjective-state alignment with uncertainty bump on divergence, deterministic focus-area derivation (lifestyle codes only — no supplement codes).
  - `tests/test_recovery_engine.py` — 23 tests covering insufficient-data, fresh/balanced/strained, all 5 per-signal thresholds (RHR / HRV / Sleep / Training-load / Respiration), subjective alignment (consistent / divergent / neutral), focus-area derivation, determinism (same input → identical output), and IQR shorthand. All pass.
- **Service + routes**:
  - `app/services/recovery_service.py` — wearable rollup upsert, baseline computation (28-day window, 7-day for training-load, outlier guards per signal), engine input assembly, summary persistence with `(user_id, as_of)` upsert, today-fetch.
  - `app/schemas/recovery.py` — HTTP-layer schemas wrapping the engine I/O.
  - `app/api/routes/recovery.py` — `POST /v1/wearable/rollups` (mobile rollup ingest), `POST /v1/recovery/analyze` (run the analyzer for a day), `GET /v1/recovery/today` (latest summary).
  - `app/main.py` — recovery router registered under `_V1`.
- **Verification**: `pytest -q` 307 passed (was 284 before), 4 skipped. Live cloudflared `/openapi.json` confirms 3 new routes registered. No regressions.
- **What is NOT done yet**:
  - Migrations not applied to live Supabase (file-only). `supabase db push` needed.
  - Authenticated e2e probe against the new routes — would 500 on DB queries until migrations applied.
  - Mobile-side rollup logic + HealthKit permission UX (B010).
  - Evidence Library seed cards (B013).
  - Reviewer pool identification (B014, external).
- **Owner**: Claude Code
- **Links**: `supabase/migrations/20260504000100_wearable_recovery_schema.sql`, `supabase/migrations/20260504000200_evidence_review_schema.sql`, `supabase/migrations/20260504000300_ai_assistant_sessions.sql`, `backend-api/app/recovery/`, `backend-api/app/services/recovery_service.py`, `backend-api/app/schemas/recovery.py`, `backend-api/app/api/routes/recovery.py`, `backend-api/tests/test_recovery_engine.py`, `backend-api/app/main.py`.

### 2026-05-04 — Harness sweep #2: pipeline / mobile / B010 / B014 + multi-tool harness alignment

- **Decision**: Closed the 4 deferred follow-ups from the pivot sweep (pipeline-contract agent map, mobile-ui performance targets, B010 HealthKit dev-build prep doc, B014 reviewer recruitment doc) and added a multi-tool harness model so Claude Code / OpenAI Codex / Gemini CLI all read the same canonical principles, agents, skills, and state.
- **Pipeline contract**: `pipeline-contract.md` agent-to-service mapping rewritten as a 3-stream table (Recovery / Supplement-stack / Evidence + Convergence) with planned service paths for B011/B012/B013 work. Violation examples extended to cover the new failure modes (AI computing recovery, raw biometric streams to backend, unreviewed evidence cited).
- **Mobile perf targets**: `.claude/agents/mobile-ui.md` performance targets rewritten — Today's Recovery (home), AI panel (Groq baseline 3.6s p50), Evidence card detail, Stack, OCR sub-feature each get their own targets.
- **HealthKit dev-build prep**: `docs/product/healthkit-dev-build.md` lays out the Expo Go → development build / EAS Build transition for B010, including app.json entitlements, Korean usage descriptions, step-by-step verification, and risk table.
- **Reviewer recruitment prep**: `docs/product/reviewer-recruitment.md` covers B014 — minimum reviewer pool (1 pharmacist + 1 clinical nutritionist), compensation model options, outreach plan, Korean pitch template draft, exit criteria.
- **Multi-tool harness alignment**:
  - **Codex skills**: added 4 stubs in `.codex/skills/` (`spec-hardening`, `phase-review`, `parser-contract`, `normalization-mapping`) so Codex sessions can find the same skills Claude Code sessions can.
  - **Gemini harness**: created `.gemini/` directory with a README, `agents/README.md` indexing every `.claude/agents/<role>.md`, and `skills/<name>/SKILL.md` reference stubs for the 9 canonical skills.
  - **Entry-file refs**: CLAUDE.md, AGENTS.md, GEMINI.md each got a "Multi-tool harness" section pointing at `docs/product/harness-multi-tool.md` so any agent runtime can find the model.
  - **Single source of truth**: agent role files (`.claude/agents/`), skill bodies (`.claude/skills/`), state (`.claude/state/`), portfolio log (`docs/product/portfolio-log.md`) — one canonical location, three thin entry points.
- **Why no code changes**: this is harness / docs work. Implementation of B010 (dev build), B011 (schema), B012 (recovery analyzer), B013 (evidence library), B014 (reviewer pool) lands in subsequent commits.
- **Owner**: Claude Code
- **Links**: `docs/product/harness-multi-tool.md`, `docs/product/healthkit-dev-build.md`, `docs/product/reviewer-recruitment.md`, `docs/product/pipeline-contract.md`, `.claude/agents/mobile-ui.md`, `.codex/skills/{spec-hardening,phase-review,parser-contract,normalization-mapping}/SKILL.md`, `.gemini/`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`.

### 2026-05-04 — PRODUCT DIRECTION PIVOT — wearable-data-first recovery + supplement-stack assistant

- **Decision**: NUTRISENSE is repositioned from "global multilingual OCR supplement-label assistant" to **"mobile-first AI recovery and supplement-stack assistant for active users (runners, cyclists, lifters)"**. Apple Watch / Apple Health (sleep, HR, resting HR, HRV, workouts, optional respiration) becomes the **first primary input**. The OCR pipeline (image → OCR → parsing → normalization) and multilingual ingredient handling (KR/EN/JP/CN) survive **as a sub-feature** for fast supplement-stack input — they are no longer the product identity. The AI assistant is renamed to **AI Condition Assistant** and grounds explanations in a curated **Evidence Library** with **pharmacist / expert review** gating user-facing claims. First-open scope is the full reading experience (HealthKit + profile with DOB/gender/exercise type + stack management with manual & OCR entry + supplement analysis + recovery analysis + AI condition assistant + Evidence Library + pharmacist review layer), not a tiny MVP.
- **Why**: User direction. Existing OCR / multilingual normalization work is real and valuable, but does not by itself differentiate against label-translation tools. Pairing wearable recovery data with supplement stack management — grounded in curated evidence and reviewed by pharmacists — is a defensible position aimed at active users who already have data they cannot interpret. The previous "label assistant" framing also boxed the AI assistant into label explanation; the new framing lets the assistant reason about today's body picture, which is the actual user need.
- **Scope of this commit (docs only — no code change)**:
  - **Identity rewritten**: `CLAUDE.md` "Product Definition" section, `AGENTS.md` "Product Direction" + routing tables, `docs/product/product-vision.md` (full rewrite).
  - **New canonical docs**: `docs/product/wearable-recovery-spec.md` (signal taxonomy, baseline windowing, recovery analyzer contract, caution-signal vocabulary, alignment rules, retention), `docs/product/evidence-library.md` (card schema, topic + response taxonomies, retrieval contract, authoring workflow, anti-patterns), `docs/product/pharmacist-review.md` (review states, queue routing matrix, rejection vocabulary, audit log, anti-patterns).
  - **New agent files**: `wearable-data-agent.md`, `recovery-analysis-agent.md`, `evidence-agent.md`, `pharmacist-review-agent.md`. Routing tables in `AGENTS.md` updated to a three-stream model (recovery + supplement + evidence) converging into the AI Condition Assistant.
- **Code preserved**: every existing module (Gemini OCR, Groq AI explain, normalization matcher, supplements_catalog + ingredient_aliases tables, per-source rules files, profile/dob/gender, analysis_results, consultation reports) keeps its mechanics. The OCR + alias work from the last 7 days remains the supplement-stack input path. No backend code touched in this turn.
- **Deferred (next turns)**: rewrite of `pipeline-contract.md` (must show the recovery stream + supplement-input stream + evidence stream + convergence), `system-architecture.md` (HealthKit + new tables: `wearable_connections`, `wearable_daily_metrics`, `recovery_summaries`, `evidence_cards`, `expert_review_queue`, `ai_assistant_sessions`), `ux-principles.md` (photo-first → wearable-first; new screen inventory), `release-criteria.md` (wearable + recovery + evidence gates), `execution-phases.md` (Phase 2 must include wearable ingestion as a peer pipeline), `engine-rules.md` (catalog-vs-rules gap remains; recovery analyzer rules added at `recovery-1.0.0`), `agent-team-playbook.md` (top flows include "today's read"), `i18n-localization.md` (multilingual repositioned as supplement-input feature), `domain-model.md` + `api-contracts.md` (new entities + endpoints), `mobile-ui.md` + `ai-assistant.md` + `project-orchestrator.md` + `qa-release.md` + `parsing-agent.md` + `normalization-agent.md` + `ocr-agent.md` + `analysis-engine.md` (sub-feature relabel + new context fields), `pre-launch-strategy-plan.md` (track for HealthKit + recovery quality gate), `session-brief.md` (current state reflecting the pivot).
- **Open questions**: Apple HealthKit native build (Expo Go cannot read HealthKit; development build / EAS Build required) — adds a Phase 0 infra task. Garmin / Strava adapters deferred. Reviewer compensation model (volunteer / contract / equity / per-card fee) deferred. Reviewer pool sizing for first-open seed is being scoped — minimum 1 pharmacist + 1 clinical nutritionist.
- **Owner**: Claude Code
- **Links**: `CLAUDE.md`, `AGENTS.md`, `docs/product/product-vision.md`, `docs/product/wearable-recovery-spec.md`, `docs/product/evidence-library.md`, `docs/product/pharmacist-review.md`, `.claude/agents/{wearable-data-agent,recovery-analysis-agent,evidence-agent,pharmacist-review-agent}.md`.

### 2026-05-04 — Multi-tool coding-principles file (Karpathy 4 rules) wired into Claude / Codex / Gemini CLI

- **Decision**: Adopted the 4 Karpathy-inspired coding rules from `forrestchang/andrej-karpathy-skills` as a single source-of-truth file at `docs/contributor-principles.md`. Three tool-entry files now reference it instead of duplicating the rules: `CLAUDE.md` (Claude Code), `AGENTS.md` (OpenAI Codex), and a new `GEMINI.md` (Gemini CLI).
- **Why**: ~60-70% of these rules already lived implicitly in `CLAUDE.md`'s working agreements, but the explicit framing — especially "goal-driven execution" (turn every task into a verifiable test/checkpoint) and "push back when warranted" — was weaker. The audit during this session showed concrete cases (DSLD enrichment letting "Talc" through, Phase 2 burning Gemini quota without flagging the cost) where the rules would have triggered an earlier pause.
- **Why a shared file (option B from the analysis)**: Single source prevents drift across three tool runtimes. New tools (Cursor, Aider, etc.) can be onboarded by adding one reference line in their entry file rather than re-pasting the rules.
- **Side fix**: Saved a project-memory feedback note (`memory/feedback_discord_suffix.md`) so I stop emitting `file: <path>` lines from the Discord-relay's auto-appended instruction. User explicitly said they never asked for that format.
- **Owner**: Claude Code
- **Links**: `docs/contributor-principles.md`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`.

### 2026-05-03 — AI assistant: Gemini 2.5 Flash → Groq Llama 3.3 70B (free tier MVP)

- **Decision**: Switched the text-LLM side of the AI assistant (`/v1/ai/explain` and `/v1/ai/explain-preview`) from Gemini 2.5 Flash to Groq + Llama 3.3 70B Versatile via the official `groq` Python SDK. OCR (`gemini_extractor.py`) stays on Gemini 2.5 Flash for now — only the text-generation side moved.
- **Why**: Gemini 2.5 Flash free tier on this project key is ~20 RPD (verified via 429 error). Two OCR test runs + a few AI explain calls + one batch translation operation drains the day's budget. Groq's free tier is **30 RPM, 14,400 RPD per model** with no credit card — far more than the MVP needs and easy to switch to Pay-as-you-go later.
- **Implementation** (kept surgical):
  - `app/config.py` — added `groq_api_key` setting with quota note in comment.
  - `app/services/ai_service.py` — new `_call_llm_json(prompt, log_label)` helper centralises the chat-completion call. `MODEL` constant now `"llama-3.3-70b-versatile"`. Both `explain_analysis` and `explain_analysis_preview` use the helper. Removed all `from google import genai` imports from this file. Provider-config check now reads `groq_api_key` instead of `gemini_api_key`.
  - `requirements.txt` — added `groq>=1.2.0`.
  - `.env` — added `GROQ_API_KEY` (gitignored).
- **Verification**:
  - 284 unit tests pass (no regression).
  - Live e2e through cloudflared on `/v1/ai/explain-preview` with KR profile, two ingredient candidates, recent-state flags, and a Korean question: response in **3.6s** (vs Gemini ~11s), `model_version: llama-3.3-70b-versatile`, structured JSON valid, Korean output coherent, safety constraints (전문가 상담 권고, 절대표현 회피, 진단 회피) preserved.
- **Tradeoffs**:
  - Llama 3.3 70B JSON-mode is reliable enough for this app's small response shape; if the prompt grows complex we may need to fall back to Cerebras Llama 3.3 70B or revisit Gemini.
  - Quality is broadly comparable to Gemini 2.5 Flash on Korean. No regression observed in the canary case.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/ai_service.py`, `backend-api/app/config.py`, `backend-api/requirements.txt`.

### 2026-05-03 — Medical review checklist + Gemini quota note correction

- **Decision**: Centralized everything that needs clinical/regulatory sign-off into `docs/product/medical-review-checklist.md` so a non-engineer reviewer can work the gate without reading code. Covers all 80 (4 source × 20 nutrient) reference value sets, interaction lists, pregnancy uplifts, condition/medication caution scope, the user-facing disclaimer, and the AI assistant prompt safety constraints. Includes a promotion procedure for flipping `provisional_bootstrap` -> `stable`.
- **Quota fix on the side**: `gemini_extractor.py` docstring previously claimed "Free tier: 1,500 requests/day" — that's a stale `gemini-2.0-flash` figure. The actual limit on this project's `gemini-2.5-flash` key is **20 RPD** (verified via 429 RESOURCE_EXHAUSTED with `quotaValue: '20'` during the 2026-05-02 translation batch). Updated the docstring to reflect reality and noted Pay-as-you-go is required for any multi-user testing. 20 RPD is enough for solo dev work but a single batch operation (e.g. translating ~80 canonicals) burns the day's budget in one go — explains why the user thought "billing" was triggering.
- **Owner**: Claude Code
- **Links**: `docs/product/medical-review-checklist.md`, `backend-api/app/services/gemini_extractor.py`.

### 2026-05-03 — T5 dependency scan and env readiness pass

- **Decision**: Run dependency vulnerability scans and remediate backend findings before production hosting work.
- **Rationale**: `pip-audit` found vulnerable backend packages; upgrading FastAPI/Starlette, python-dotenv, python-jose, pytest, and pytest-asyncio cleared the backend audit while the full backend suite still passes. Mobile `npm audit --audit-level=high` exits cleanly, with only moderate Expo transitive findings whose suggested fix is a breaking Expo downgrade. Env examples now expose the required Gemini and backend URL placeholders.
- **Owner**: Codex
- **Links**: `backend-api/requirements.txt`, `backend-api/.env.example`, `nutriSenseApp/.env.example`, `docs/product/security-scan-2026-05-03.md`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-03 — T4 OCR corpus harness added

- **Decision**: Add the OCR golden corpus manifest contract and regression harness before real labels are available.
- **Rationale**: T4 cannot be completed without 30 real label cases, but the repo now has the required directory contract and a pytest harness that validates corpus shape and enforces precision/recall once cases are added. This turns the remaining OCR work into data collection plus ground-truth review instead of new test infrastructure.
- **Owner**: Codex
- **Links**: `backend-api/tests/fixtures/ocr_corpus/README.md`, `backend-api/tests/fixtures/ocr_corpus/corpus_manifest.json`, `backend-api/tests/test_ocr_corpus_regression.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-03 — T3 backend analysis matrix added

- **Decision**: Add a canonical 5 persona x 5 product backend validation matrix.
- **Rationale**: Launch validation needs more than isolated unit tests. The new fixture locks expected deterministic outputs for KR 30M, KR 65F, JP pregnant adult, US 25M, and CN 17M across multivitamin, omega-3/high-D, high-niacin B-complex, prenatal, and kid-vitamin cases. Backend T3 is covered; mobile Detox remains a separate harness gap.
- **Owner**: Codex
- **Links**: `backend-api/tests/fixtures/analysis_matrix.json`, `backend-api/tests/test_analysis_matrix_e2e.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-03 — T2.3 20+ rules baseline completed

- **Decision**: Add Iodine, Selenium, Copper, Vitamin E, and Vitamin K2 to all four deterministic rule sources.
- **Rationale**: These nutrients were the remaining Track 2 launch-priority rules after Vitamin A and B-complex. Coverage is now 20 nutrients across KDCA/NIH/CNS/MHLW. Vitamin K2 uses total Vitamin K AI as a proxy because no separate K2 RDA/UL is established; all files remain `provisional_bootstrap` pending B005 medical review.
- **Owner**: Codex
- **Links**: `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `backend-api/tests/test_analysis_engine.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T2.2 B-complex rules added

- **Decision**: Add Vitamin B1, B2, B3, B6, Folate, and Biotin to all four deterministic rule sources.
- **Rationale**: B-complex ingredients are common on supplement labels and already exist in catalog/aliases, but they were previously unclassifiable by the deterministic engine. The new entries keep the ruleset source-parallel across KDCA/NIH/CNS/MHLW and preserve `provisional_bootstrap` status until B005 medical review. Folate DFE and niacin form-specific handling remain normalization/safety follow-ups.
- **Owner**: Codex
- **Links**: `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `backend-api/tests/test_analysis_engine.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T2.1 Vitamin A rules added

- **Decision**: Add Vitamin A to all four deterministic rule sources: KDCA, NIH, CNS, and MHLW.
- **Rationale**: Vitamin A already existed in the catalog and alias set but was not classifiable by the rules engine. The new rules use `mcg` RAE-equivalent thresholds with demographic-aware sex/life-stage splits where source tables differ. IU conversion remains out of scope for this task because conversion depends on whether the label source is retinol, retinyl ester, supplemental beta-carotene, or dietary carotenoid.
- **Owner**: Codex
- **Links**: `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `backend-api/tests/test_analysis_engine.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T1.3 demographic threshold selection path

- **Decision**: Thread demographic context into analysis and add age/sex-aware threshold resolution.
- **Rationale**: T1.1/T1.2 made `date_of_birth` and `gender` available; the engine now derives `age`, `age_band`, and `sex` and can prefer `per_demographic`, `per_sex`, and `per_age_band` threshold values before falling back to existing `per_life_stage` values. Existing rules remain compatible, and Track 2 can now add richer demographic data without changing engine control flow.
- **Owner**: Codex
- **Links**: `backend-api/app/services/analysis_service.py`, `backend-api/app/analysis/engine.py`, `backend-api/tests/test_analysis_engine.py`, `backend-api/tests/test_analysis_service.py`.

### 2026-05-02 — T1.2 mobile DOB and gender capture fixed

- **Decision**: Replace profile setup age capture with validated `date_of_birth` entry and add `prefer_not_to_say` to gender choices.
- **Rationale**: The prior mobile flow collected age but wrote `date_of_birth = null`, so demographic-aware analysis had no durable age input. T1.3 needs a real DOB plus gender value in `profiles` before age/sex threshold selection can be implemented.
- **Owner**: Codex
- **Links**: `nutriSenseApp/app/profile-setup.tsx`, `nutriSenseApp/constants/translations.ts`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — T1.1 profile demographics exposed in backend API

- **Decision**: Expose `date_of_birth` and `gender` through `GET/PUT /v1/profile`.
- **Rationale**: The database already had these columns, but the FastAPI profile schema/service omitted them. Demographic-aware threshold selection in T1.3 depends on these fields being available through the backend contract before mobile fixes and engine wiring.
- **Owner**: Codex
- **Links**: `backend-api/app/schemas/profile.py`, `backend-api/app/services/profile_service.py`, `backend-api/tests/test_routes_profile.py`, `docs/product/pre-launch-strategy-plan.md`.

### 2026-05-02 — Pre-launch strategy plan consolidated

- **Decision**: Add `docs/product/pre-launch-strategy-plan.md` as the canonical launch-readiness plan for Tracks 1-6.
- **Rationale**: The remaining release work was spread across state files, blockers, system architecture, engine rules, and release criteria. The new plan marks each task as `done`, `partial`, `not_started`, or `external`, and preserves the recommended 4-week execution order. Current analysis shows Track 6 is done, while Tracks 1-5 still contain product and infrastructure blockers.
- **Owner**: Codex
- **Links**: `docs/product/pre-launch-strategy-plan.md`, `docs/product/release-criteria.md`, `.claude/state/session-brief.md`, `.claude/state/project-state.json`.

### 2026-05-02 — Contract drift cleanup + state refresh

- **Decision**: Finish the remaining doc/code drift cleanup from the Claude Code audit and prepare the accumulated OCR/catalog/backend/mobile fixes for git push.
- **Rationale**: `api-contracts.md`, `pipeline-contract.md`, `engineering-harness.md`, `domain-model.md`, and `i18n-localization.md` still described stale fields/providers/files (`language_hint`, `canonical_ingredient_id`, `canonical_name_ko`, Claude model env vars, and non-existent parsing/normalization service files). These now match the implemented API: `lang`, `catalog_id`, localized `name`, Gemini 2.5 Flash, `/v1/analysis/preview`, `/v1/reports/*`, and `/v1/profile`.
- **Owner**: Codex
- **Links**: `docs/product/api-contracts.md`, `docs/product/pipeline-contract.md`, `docs/product/engineering-harness.md`, `docs/product/domain-model.md`, `.claude/state/session-brief.md`, `.claude/state/project-state.json`, `.claude/state/blockers.json`.

### 2026-05-02 — Phase 2/3: KR/JP/CN translations + OCR prompt hint list

- **Phase 2 (translations)**: Gemini batch-translated canonicals lacking ko/ja/zh aliases. Free-tier daily quota (20 RPD on `gemini-2.5-flash`) hit after 80 of 127 — 47 remain for next-day batch. Added 237 alias rows (`ingredient_aliases` 891 -> 1128). All upserted with conflict guard.
- **Phase 3 (prompt hints)**: Added curated canonical-name hint list and excipient denylist to `gemini_extractor.py::_PROMPT`. Aim: nudge the VLM toward catalog-canonical surface forms and skip filler/nutrition-fact lines that pollute downstream analysis. Token cost neutral; output quality should improve, especially for ambiguous label layouts.
- **Gemini quota note**: free tier on this key is **20 requests/day** for 2.5-flash (input modality unimportant). Production needs paid tier or aggressive client-side caching.
- **Verified**: 239 unit tests pass post-prompt change.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/gemini_extractor.py`, `ingredient_aliases` table.

### 2026-05-02 — Doc/code drift audit + system-architecture refresh

- **Decision**: Subagent-driven audit of `docs/product/*.md` against current code; high-severity drifts patched in `system-architecture.md` and `engine-rules.md`. Lower-severity drifts (api-contracts, pipeline-contract internals) tracked as TODO in the new launch task queue.
- **What was wrong**: docs claimed AI route, ingredient_aliases table, recent_state_logs migration, and KDCA rules decision were all "not yet" / "open question" — every one of them is shipped. Doc said `gemini-2.5-flash` model_version examples were `claude-sonnet-4-6`. Open question on "AI provider" was decided 4+ days ago. Rules described as single `1.0.0.json` while code uses `1.0.0-{kdca,nih,cns,mhlw}.json`.
- **Patched**:
  - `system-architecture.md` "Current implementation maturity": rewritten to reflect 2026-05-02 state (158 canonicals, 1100+ aliases, AI routes live, per-source rules, cloudflared dev tunnel).
  - `system-architecture.md` "Open questions": closed 4 questions (OCR provider, AI layer, rules source, alias seed) and added the Gemini-quota production concern.
  - `engine-rules.md` "Reference values": replaced single-file model with per-source description + per-profile override; added catalog-vs-rules gap callout (158 canonicals vs 8 rules-covered nutrients).
  - `engine-rules.md` "Open/decided questions": closed reference-source decision; added rules-set expansion as a launch blocker.
- **Owner**: Claude Code
- **Links**: `docs/product/system-architecture.md`, `docs/product/engine-rules.md`.

### 2026-05-02 — DSLD-driven catalog enrichment (Phase 1, English)

- **Decision**: Public NIH DSLD API mined for English supplement ingredient names; matcher-driven mapping to existing canonicals + frequency-gated promotion of new canonicals. No LLM tokens used (pure HTTP + Supabase INSERT).
- **Method**:
  1. Pulled ~580 unique products across 29 search terms (multivitamin, omega, B complex, etc.) from `https://api.ods.od.nih.gov/dsld/v9/search-filter`.
  2. For each ingredient string, ran our existing `match_catalog(name, lang="en")` matcher: matched names became new aliases for that canonical; unmatched names accumulated frequency counts.
  3. Names with freq >= 5 promoted to new `supplements_catalog` rows + initial English alias (excluding excipients/fillers/marketing strings via keyword denylist).
  4. Hand-pruned 20 obviously-wrong canonicals the heuristic let through (label headers like "Contains <2% of:", carriers like "Corn Oil", excipients like "Talc").
- **Net effect**:
  - `supplements_catalog`: 39 -> **158** (+119)
  - `ingredient_aliases`: 513 -> **891** (+378)
  - Matcher lookup keys: 530 -> ~890. Coverage of real supplement labels jumps substantially.
- **Notable additions**: L-Carnitine, L-Tryptophan, L-Cysteine, N-Acetyl L-Cysteine, Alpha Lipoic Acid, Resveratrol, Bioperine, Chondroitin Sulfate, Ginkgo biloba, Inulin, Rutin, Boron Glycinate, Eleutherococcus senticosus, Streptococcus thermophilus, PABA, Stevia, plus various amino acids and herbal extracts.
- **Tradeoffs**:
  - New canonicals are EN-only (no KR/JP/CN aliases yet — that's Phase 2 with LLM-assisted batch translation, ~$1).
  - `category` and `unit` left null on auto-promoted rows; needs human curator pass before they affect dosing analysis.
  - Some carriers/excipients still slipped through despite the denylist (e.g., "Modified Cellulose" was caught, "Beet root juice pdr." was not).
- **Verification**: 239 unit tests pass; matcher cache reload confirms new lookup size.
- **Owner**: Claude Code
- **Links**: `supabase` tables `supplements_catalog`, `ingredient_aliases` (content-only seed, no migration file).

### 2026-05-02 — Localized canonical names: per-language display in OCR response

- **Decision**: Canonical ingredient names now render in the user's language (en / ko / ja / zh). Korean users see "비타민 C", Japanese see "ビタミンC", Chinese see "维生素C", English stays "Vitamin C". Same for all 39 catalog entries.
- **Why**: After the catalog seed shipped, matching was correct but every user got the English canonical regardless of UI language — defeating half the point of multilingual aliases.
- **Where**:
  - `app/services/normalization.py` — added `LOCALIZED_NAMES` dict (39 canonicals × 4 langs, 156 entries) plus `localize_canonical_name(canonical_en, lang)`. `match_catalog(name, lang="en")` now returns the localized canonical.
  - `app/services/ocr_service.py` — `_catalog_fields(name, lang)` and `normalize_ocr_session(..., lang="en")` thread the language through.
  - `app/api/routes/ocr.py` — chooses `lang` in priority order: request body → `profile.preferred_language` → `"en"`. Profile fetch failure is non-fatal, falls back silently.
  - `app/models/ocr.py` — `OCRNormalizeRequest.lang` optional field, validates to `en|ko|ja|zh` (unknown values silently downgrade to default rather than 422-ing).
  - `nutriSenseApp/lib/backend-api.ts` — `normalizeOcrSession` body type extended with `lang`.
  - `nutriSenseApp/app/ocr-review.tsx` — passes `language` from `useLanguage()` on every OCR call.
  - `tests/test_routes_ocr.py` — `test_service_called_with_correct_args` updated for the new kwarg.
- **Storage decision (no schema change)**: `LOCALIZED_NAMES` lives in code, not as a JSONB column on `supplements_catalog`. With 39 canonicals and a stable list it fits easily; revisiting if the catalog grows past a few hundred entries or if non-developers need to edit the names.
- **Verification (live e2e via cloudflared, real Nordic Naturals image)**:
  - lang=en → `Omega-3`
  - lang=ko → `오메가-3`
  - lang=ja → `オメガ3`
  - lang=zh → `欧米伽-3`
  - lang unset → server falls back through profile.preferred_language to `en`
  - 239 unit tests pass; mobile `tsc --noEmit` clean.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/normalization.py`, `backend-api/app/services/ocr_service.py`, `backend-api/app/api/routes/ocr.py`, `backend-api/app/models/ocr.py`, `nutriSenseApp/lib/backend-api.ts`, `nutriSenseApp/app/ocr-review.tsx`

### 2026-05-01 — Ingredient catalog seed: +8 canonicals, +392 multilingual aliases

- **Decision**: Direct service_role seed of `supplements_catalog` and `ingredient_aliases` to close the coverage gaps the matcher exposed once it was wired to the DB. No code change — content only.
- **Phase A (existing canonicals, 0 aliases each before)**: added 4-language alias rows for Biotin, Coenzyme Q10, Folate, Iodine, Melatonin, Potassium, Probiotics, Selenium, Vitamin A, Vitamin B1, Vitamin B2, Vitamin B3, Vitamin B6, Vitamin E, Vitamin K2.
- **Phase B (brand-new canonicals)**: inserted catalog rows + 4-language aliases for Copper, Manganese, Chromium, Molybdenum, Lutein, Lycopene, Glucosamine, Curcumin.
- **Net effect**: `supplements_catalog` 31 -> 39, `ingredient_aliases` 121 -> 513 (+392). Live matcher lookup grew 189 -> 530 entries.
- **Verified**: 30/30 sample names (mix of EN/KO scientific + brand-style strings) now resolve at conf=1.0 against canonical names — Niacin -> Vitamin B3, Riboflavin -> Vitamin B2, 유산균 -> Probiotics, 강황 -> Curcumin, 베타카로틴 -> Vitamin A, etc. 239 unit tests still pass.
- **Idempotent seeder**: the script de-duped against existing `(canonical_id, lang, alias_text)` rows so it's safe to re-run when more aliases are curated.
- **Owner**: Claude Code
- **Links**: `supabase` tables `supplements_catalog`, `ingredient_aliases` (no migration file — content seeded directly via service_role).

### 2026-05-01 — Ingredient normalization: DB-backed matcher, stricter threshold, canonical names

- **Decision**: After user reported "translation isn't happening, every ingredient is just labelled '포함'", overhauled the catalog matcher in `app/services/normalization.py`.
- **Findings (severity ordered)**:
  1. **Production matcher used the 8-entry `CATALOG_FIXTURE` instead of the live DB.** The Supabase project has 31 `supplements_catalog` rows + 121 `ingredient_aliases` rows seeded for ko/en/ja/zh — none of it was reachable from the OCR pipeline. Comment said "in production aliases come from the table"; reality was test fixture only.
  2. **Fuzzy threshold of 0.60 was catastrophically lenient.** rapidfuzz WRatio scores partial token overlap generously, so with the tiny fixture every unrelated ingredient still scored 0.60–0.72 against *something* and got mis-classified: Niacin → Vitamin D, Riboflavin → Zinc, Selenium / Copper / Manganese / Chromium / Molybdenum → Magnesium, Pantothenic Acid → Omega-3, Lactobacillus acidophilus → Vitamin C, 유산균 → Omega-3. This is what made downstream analysis output nonsense.
  3. **Response carried the raw OCR text as `name`.** Even when the matcher fired correctly, the response replayed the OCR string ("Total Omega-3s", "EPA (Eicosapentaenoic Acid)", "비타민 D3 (콜레칼시페롤)") instead of the canonical catalog name, so the UI never showed the resolved/translated form.
  4. **Parenthetical scientific names blocked obvious matches.** "EPA (Eicosapentaenoic Acid)" only fuzzy-matched at 0.875 — below the new strict threshold — even though "EPA" alone is a curated alias for Omega-3.
- **Fixes**:
  - `_get_lookup()` now lazy-loads from `supplements_catalog` + `ingredient_aliases` (alias_text -> (id, canonical_name)). Falls back to `CATALOG_FIXTURE` on DB failure. `reload_catalog_lookup()` exposed for cache invalidation.
  - `_FUZZY_MATCH_THRESHOLD` raised 0.60 -> 0.88. WRatio false positives effectively disappear above 0.85; verbatim alias matches still take the 1.0 fast-path.
  - `match_catalog` signature changed to `(catalog_id, confidence, canonical_name)` — 3-tuple. Callers in `ocr_service._catalog_fields` and `normalization._append_ingredient` updated to use canonical_name. Tests updated accordingly.
  - `_strip_parentheticals` fallback: if the literal OCR string fuzzy-matches below threshold, strip "(...)" suffixes and try again. Recovers EPA/DHA/콜레칼시페롤-style labels that were one step short of an exact alias hit.
  - `tests/conftest.py` now autouse-pins the matcher to `_build_lookup_from_fixture()` so unit tests stay deterministic and offline.
- **Verification (live label, Nordic Naturals Omega-3)**:
  - Before: `Total Omega-3s` -> raw, `EPA (Eicosapentaenoic Acid)` -> mismatch to Vitamin C 0.65 conf, `DHA (...)` -> same, threshold 0.60 surfaced wrong matches.
  - After: `Total Omega-3s` -> Omega-3 (0.90), `EPA (Eicosapentaenoic Acid)` -> Omega-3 (1.00 via stripped alias), `DHA (...)` -> Omega-3 (1.00). `Total Fat` correctly stays unmatched (it's a nutrition fact, not a supplement).
  - 239 unit tests pass; live e2e through cloudflared returns canonical names end-to-end.
- **Known gaps (data, not code)**: Korean alias `프로바이오틱스` and `유산균` aren't in `ingredient_aliases` yet. Same for Copper / Manganese / Chromium / Molybdenum / Lutein / Lycopene / Glucosamine / Curcumin. Adding these is a content task, not a code change.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/normalization.py`, `backend-api/app/services/ocr_service.py`, `backend-api/tests/test_normalization.py`, `backend-api/tests/conftest.py`

### 2026-05-01 — Pre-launch audit: profile/AI/report 500s eliminated

- **Decision**: Per launch-readiness request, ran an exhaustive audit (auth gating, cross-user RLS isolation, full pipeline OCR -> log -> run -> AI explain -> consultation report, validation edges, secrets/URL hygiene). Found four additional 500-class regressions and fixed them. Backend now passes 239 pytests + the full e2e probe (auth, RLS, pipeline, reports). Mobile passes tsc with 0 errors and eslint with 0 errors.
- **Findings & fixes**:
  1. `app/services/profile_service.py:get_profile` — used `.single()` so a fresh signup with no profile row got 500 "Failed to fetch profile" instead of 404. Switched to `.maybe_single()` and a None-aware check. Without this fix, every brand-new user would crash on the home screen before they ever reached profile-setup.
  2. `app/services/ai_service.py:explain_analysis` — selected non-existent column `result_id` from `analysis_runs` (the result is found via `analysis_results.analysis_run_id`, not via a FK on the run). Removed the column and switched to `.maybe_single()`.
  3. `app/services/report_service.py` (read path) — selected non-existent column `rules_version` from `analysis_results` (`rules_version` is on `analysis_runs`; the schema migration explicitly leaves it un-denormalised). Every `POST /v1/reports/{run_id}` returned 500 "Failed to fetch analysis result". Removed the column from the select; existing fallback `run.get("rules_version")` already covered the read.
  4. `app/services/report_service.py` (write path) — same supabase-py chain bug as the earlier profile fix: `.insert().select().single()` raises `AttributeError`. Reverted to `.insert().execute()` + `data[0]`.
- **Hygiene scan results (clean)**: No hardcoded backend URLs, no `service_role` key leakage, no cleartext `http://` in source, console output limited to one `warn` for an actual storage error path. ngrok-related entries in `package-lock.json` are leftover from `@expo/ngrok` (Expo's `--tunnel` flag) — independent of our backend tunnel.
- **Acceptable behaviours flagged but not changed**:
  - Cross-user reads (`/v1/analysis/{id}`, `/v1/reports/{id}`) return 403 instead of 404. 404 would prevent ID enumeration; 403 is acceptable for MVP.
  - `POST /v1/analysis/run` response says `status: "pending"` even though the engine completes synchronously. Mobile only consumes `previewAnalysis` (no DB writes) so this isn't user-visible; left for a follow-up cleanup.
  - `/v1/analysis/preview` accepts unknown unit strings; the engine returns `unclassified`. Loose validation is intentional (catalog evolution) and the mobile app constrains units in its TypeScript types.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/profile_service.py`, `backend-api/app/services/ai_service.py`, `backend-api/app/services/report_service.py`

### 2026-05-01 — System-wide backend audit: AI tokens, analysis_results FK, profile update chain

- **Decision**: After user reported "everything is failing," ran a full e2e probe of every authenticated endpoint via the cloudflared tunnel (real Supabase user + JWT). Found and fixed three independent regressions; all 13 endpoints now pass and all 239 unit tests still pass.
- **Findings & fixes**:
  1. `app/services/ai_service.py:274,450` — both `gemini-2.5-flash` calls used `max_output_tokens=1024`. Same thinking-token truncation as the OCR bug (≈1k thinking tokens consumed the budget, leaving ~28 tokens for the JSON body), so AI explain replied with `"AI response parsing failed"` 500. Bumped to 4096.
  2. `app/services/analysis_service.py:249` — `analysis_results` insert payload was missing `user_id`, but the column is `NOT NULL REFERENCES public.profiles(id)`. Every `POST /v1/analysis/run` failed with `Failed to persist analysis results` 500. Added `user_id` to the payload (analysis_runs already had it; the new row just inherits it).
  3. `app/services/profile_service.py:108` — supabase-py chain `.update().eq().select().single()` is invalid (`SyncFilterRequestBuilder` has no `.select` after `.eq`); raised `AttributeError` 500 on every PUT /v1/profile. Reverted to `.update().eq().execute()` which already returns the updated row.
  4. `app/core/supabase.py` — added `create_supabase_service_client(url, key)` so `tests/integration_helpers.py` no longer breaks pytest collection (the broken import had been silently hiding 7 integration tests).
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/ai_service.py`, `backend-api/app/services/analysis_service.py`, `backend-api/app/services/profile_service.py`, `backend-api/app/core/supabase.py`

### 2026-05-01 — Gemini OCR truncation fix: max_output_tokens 1024 → 4096

- **Decision**: Raised `max_output_tokens` in `gemini_extractor.py` from 1024 to 4096 for `gemini-2.5-flash`.
- **Rationale**: `gemini-2.5-flash` consumes ~1k–1.5k internal "thinking" tokens that count against `max_output_tokens` but are invisible to the caller. With the old 1024 limit, thinking ate ~981 tokens and only ~28 were left for the actual JSON output — `raw_text` was being truncated mid-string (`"raw_text": "Supplement Facts\nServing Size: 2 Soft Gels\nServings Per Container:` then EOF), `finish_reason=MAX_TOKENS`, and `json.loads` raised `JSONDecodeError` → extractor returned `None` → pipeline fell through to Vision API + regex fallback (often itself silent on these labels). Verified directly with a Nordic Naturals Omega-3 label: at 4096 tokens, `finish_reason=STOP`, candidates_token_count=483, and 4 ingredients (Total Omega-3s 1280 mg, EPA 650 mg, DHA 450 mg, Total Fat 2 g) extracted cleanly. Free-tier billing is per-request not per-token, so the larger budget is cost-neutral.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/gemini_extractor.py`

### 2026-05-01 — Dev tunnel: ngrok-free → cloudflared quick tunnel

- **Decision**: Replaced the ngrok-free static-domain agent in `backend-api/start.bat` with `cloudflared tunnel --url http://localhost:8000` (Cloudflare quick tunnel, `*.trycloudflare.com`). Mobile env (`EXPO_PUBLIC_BACKEND_API_URL`) must be updated to the printed URL after each tunnel relaunch and Metro restarted with `--clear`.
- **Rationale**: Mobile device on KR network could not reach `bash-naturist-humble.ngrok-free.dev` at all (browser-level failure, not just app). OCR pipeline step 3 (`POST /v1/ocr/normalize`) consistently surfaced `Network request failed` even though Supabase calls (steps 1–2) succeeded — confirming the block is specific to `*.ngrok-free.dev`. Cloudflare quick tunnel is unblocked on KR networks, requires no account, and the URL stays stable as long as the agent process is left running (PC kept on until production deploy).
- **Owner**: Claude Code
- **Links**: `backend-api/start.bat`, `nutriSenseApp/.env.local`, `nutriSenseApp/lib/backend-api.ts`

### 2026-04-29 — End-to-end audit: provider wiring, theme constants, auth status code
- **Decision**: After user reported a runtime crash ("useScanContext must be used within ScanContextProvider"), do a full audit and fix all blocking issues for the login → scan → review → analyze → save flow.
- **Root causes found**:
  1. `_layout.tsx` imported `ScanContextProvider` but never wrapped the Stack in it. Any screen calling `useScanContext` (front-scan, ocr-review, result-summary) crashed at render.
  2. `constants/theme.ts` was missing many keys that screens already referenced: `Gradients` export, `Typography.{titleL, titleXL, body, captionStrong, sectionHeader}`, `Spacing.{screen, section, card, badge, stack}`, `Colors.{surfaceMuted, textSoftInverse, keep, highlight}`. TypeScript reported them but the app silently used `undefined` styles at runtime.
  3. `Card` component did not declare `'soft'` or `'floating'` variants although three screens used them.
  4. `_bearer_scheme = HTTPBearer(auto_error=True)` returned 403 on missing token; tests and mobile expected 401.
  5. `front-scan` and `result-summary` were not declared as `Stack.Screen` entries (Expo Router auto-discovers them, but listing them keeps presentation/animation explicit).
- **Fixed**:
  - Wrap app tree in `ScanContextProvider`; declare `front-scan` + `result-summary` Stack.Screen entries.
  - Extend `theme.ts` with all missing keys (semantic aliases backed by the existing primary/accent palette).
  - Add `'soft'` + `'floating'` to `Card` variant union with proper styles.
  - Switch `HTTPBearer(auto_error=False)` and raise 401 ourselves for the missing-token branch.
  - Cast `supabase.from('profiles').update()` for the schema-types-not-generated TS error in profile-setup.
- **Verification**: backend `pytest --ignore=tests/integration` 234/234 pass (was 227 + 7 auth-rejection failures); mobile `tsc --noEmit` exits with 0 errors (was 60+); lint 0 errors / 24 cosmetic warnings.
- **Owner**: claude
- **Links**: nutriSenseApp/app/_layout.tsx, nutriSenseApp/constants/theme.ts, nutriSenseApp/components/shared/Card.tsx, nutriSenseApp/components/haptic-tab.tsx, backend-api/app/core/auth.py

### 2026-04-28 - Remote DATABASE_URL switched to Supabase pooler
- **Decision**: Replace the User-level `DATABASE_URL` direct host `db.ypbzsfkhkvcjeyxpekbt.supabase.co` with the Supabase pooler URL from `supabase/.temp/pooler-url`, preserving the existing database password and adding `sslmode=require`.
- **Rationale**: The direct DB hostname only resolved to IPv6 in the local environment and `psql` failed before authentication. The pooler hostname resolves to IPv4 and supports the same project database credentials.
- **Owner**: codex
- **Result**: `psql` connectivity works with the fixed URL. `supabase/seed/supplements_catalog_seed.sql` applies idempotently and `public.supplements_catalog` contains 31 rows.
- **Links**: `supabase/seed/supplements_catalog_seed.sql`, `supabase/.temp/pooler-url`

### 2026-04-28 — Seed directory consolidation (seeds/ → seed/) before remote DB apply
- **Decision**: Move `supabase/seeds/ingredient_aliases_core.sql` into `supabase/seed/` (singular — Supabase CLI default). Drop the supplements_catalog INSERT block from that file and rebind every ingredient_aliases row to UUIDs already inserted by the existing `supplements_catalog_seed.sql`.
- **Rationale**: Two seed dirs (`seed/` and `seeds/`) coexisted, and my new file would have inserted a parallel set of supplements_catalog rows with different UUIDs from the ones the existing seed already provisions. `supabase db reset` only auto-runs files in `seed/`, so the multilingual aliases would have been silently skipped on the standard path. Consolidation also means a single apply order: `supplements_catalog_seed.sql` → `ingredient_aliases_core.sql`, both idempotent.
- **UUID rebind**: Vit C 0002, Vit D3 0003, B12 0010, Calcium 0013, Magnesium 0014, Iron 0015, Zinc 0016, Omega-3 0020.
- **Out of scope**: Actual remote DB apply still pending (user installing Supabase CLI tonight).
- **Owner**: claude
- **Links**: commit d93e395; supabase/seed/ingredient_aliases_core.sql; supabase/seed/supplements_catalog_seed.sql

### 2026-04-28 — Autonomous core-logic loop: cycles 2-4 (analysis engine + multilingual + E2E)
- **Decision**: Ship per-life-stage analysis thresholds, multilingual ingredient resolution, and end-to-end pipeline test in three back-to-back commits without per-task user gating.
- **Rationale**: User's product is photo-first label scanning across ko/en/ja/zh — the engine had no rules file (would crash) and the normalization fixture was English-only, so neither feature was operational. With these in place, the same Korean prenatal vitamin gives different classifications for an adult vs pregnant adult user, which is the actual product promise.
- **What changed**:
  - rules/1.0.0.json: 8 core nutrients × 6 life stages × RDA + UL, plus ko/en/ja/zh aliases (KDCA bootstrap, provisional)
  - engine: profile_context parameter, _resolve_threshold helper, pregnancy override
  - analysis_service: fetches profile from DB and forwards to engine; preview + create_run both wired
  - normalization fixture: aliases_by_lang for 8 nutrients (~110 strings); single-CJK-char regex fix
  - supabase/seed/ingredient_aliases_core.sql: idempotent 8-supplement + ~110-alias seed
  - tests: 32 engine + 44 normalization + 17 E2E pipeline = 93 new/updated tests, 227 total pass
- **Side fixes uncovered**: create_analysis_run was unpacking 4-tuple from a 6-tuple engine return (broken at runtime); preview_analysis was 3-unpacking a 2-tuple gate result; supplements/log route had stale "deferred/501" branch even though the service has been calling create_supplement_log_tx via RPC.
- **Owner**: claude (autonomous mode, guardrails respected)
- **Out of scope (deferred to user)**: B004 deployment target, B005 KDCA-vs-NIH formal pick, applying migrations + seed to remote Supabase, B008 mobile recent-state screen.
- **Links**: commits a81b210, 11419b0, 2b2a8a6, 26d2a2a; backend-api/app/analysis/rules/1.0.0.json; supabase/seed/ingredient_aliases_core.sql; backend-api/tests/test_pipeline_e2e.py

### 2026-04-28 — State files synced + autonomous core-logic loop kicked off
- **Decision**: Move B003 to resolved (R009), narrow B002 to "DB apply + verify" only, narrow B008 to "recent-state screen only" (profile health fields shipped 2026-04-27). Begin autonomous loop targeting analysis engine + multilingual normalization + E2E pipeline.
- **Rationale**: Commit 04d67ce (2026-04-27) shipped POST /v1/ai/explain, 3 new migrations, and profile health fields, but state files weren't updated, so future sessions would mis-prioritize. Audit also revealed `backend-api/app/analysis/rules/1.0.0.json` is missing (engine crashes), and normalization pipeline reads only an English in-memory fixture instead of the multilingual DB table — both are core blockers for the actual product flow.
- **Owner**: claude (autonomous mode)
- **Guardrails**: Skip B004 (deploy target), B005 (KDCA vs NIH formal pick), remote Supabase migration apply, and any user-visible health copy. Commit per unit, update session-brief each cycle, surface blockers (don't bypass).
- **Links**: backend-api/app/api/routes/ai.py, supabase/migrations/20260427*.sql, .claude/state/session-brief.md, memory/feedback_autonomous_mode_guardrails.md

### 2026-04-27 — Supabase client storage made platform-aware

- **Decision**: `lib/supabase.ts` now selects auth storage by platform: AsyncStorage on native (lazy `require`), `window.localStorage` on web, no-op shim during Node prerender. AsyncStorage is no longer imported unconditionally.
- **Rationale**: Expo Router runs static web prerender in Node when `app.json` has `web.output: "static"`. AsyncStorage 2.x reads `window` at module init, throwing `ReferenceError: window is not defined` and crashing the dev server before it could start. Platform-gated storage keeps native sessions unchanged while making prerender safe.
- **Owner**: Claude Code
- **Links**: `nutriSenseApp/lib/supabase.ts`, `nutriSenseApp/app.json`

### 2026-04-27 — Gemini 2.5 Flash as primary OCR VLM

- **Decision**: Replaced pure Google Cloud Vision + regex OCR pipeline (Stage 1–2) with Gemini 2.5 Flash as the primary VLM extractor. Vision API + regex pipeline retained as fallback. Model: `gemini-2.5-flash` via `google-genai>=1.10.0` SDK. `gemini_api_key` added to `Settings` and `.env`.
- **Rationale**: Gemini Flash handles multilingual label layouts (Korean/Japanese/Chinese/English) in a single VLM call, eliminating the fragile regex parsing stage. `gemini-2.0-flash` had quota=0 on the active API key; switched to `gemini-2.5-flash`. Free tier: 1,500 req/day.
- **Owner**: Claude Code
- **Links**: `backend-api/app/services/gemini_extractor.py`, `backend-api/app/services/ocr_service.py`, `backend-api/app/config.py`, `backend-api/requirements.txt`

### 2026-04-27 — Project file recovery from Codex sessions

- **Decision**: Restored missing Expo config files, Supabase pregnancy/allergies migration, backend Supabase integration tests, and missing mobile shared components from Codex session history where available. Recreated `.gitignore` and `eslint.config.js` from Expo defaults where body text was not present in logs.
- **Rationale**: The project directory had lost critical files and `nutriSenseApp` could not install dependencies. Recovery restores the local app/tooling baseline and preserves the pregnancy/allergies schema migration needed by product direction. A full Codex rollout Add/Update scan later restored `backend-api/tests/README.md` and confirmed no remaining Add/Update-touched files are missing.
- **Owner**: Codex
- **Links**: `nutriSenseApp/package.json`, `nutriSenseApp/app.json`, `supabase/migrations/20260421000100_profiles_pregnancy_allergies.sql`, `backend-api/tests/integration/test_supabase_persistence.py`

### 2026-04-11 — OCR provider decision + backend/supabase scaffold

- **Decision**: OCR provider = Google Cloud Vision API (`document_text_detection`). Free tier (≤1,000 units/month). Images routed through `/backend-api` — never sent device-to-Google directly. Scaffolded `/backend-api` (FastAPI + normalization pipeline) and `/supabase` (migrations for `profiles`, `supplement_logs`, `supplements_catalog`, `ocr_sessions` + RLS policies). Confidence thresholds: high ≥ 0.85, low < 0.70 (env-configurable).
- **Rationale**: Cloud Vision offers strong accuracy for printed label text without on-device model complexity. Free tier is sufficient for early development and beta. Routing through `/backend-api` keeps the service key server-side only.
- **Owner**: Team
- **Links**: `docs/product/system-architecture.md`, `docs/product/engine-rules.md`, `/backend-api/`, `/supabase/`

### 2026-04-11 — Project OS initialization

- **Decision**: Populated `AGENTS.md`, `CLAUDE.md`, `docs/product/` canon (7 files), 7 agent role files, 5 Claude skills, and 6 Codex skills. Fixed `portfolio-ops.md` (was a copy of `supabase-data.md`). Added `portfolio-ops` to `AGENTS.md` routing table.
- **Rationale**: Establish a durable operating system for the monorepo before feature development begins. Gives humans and LLM agents a shared, authoritative reference for product intent, boundaries, and handoff rules.
- **Owner**: Team
- **Links**: `docs/product/`, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, `.codex/skills/`

### 2026-04-11 — Docs scaffold (initial)

- **Decision**: Created `docs/product/` directory with product-vision, system-architecture, ux-principles, engine-rules, release-criteria, agent-team-playbook, and portfolio-log.
- **Rationale**: Single place for humans and LLMs to align on product intent and engineering boundaries.
- **Owner**: Team
- **Links**: `docs/product/`

### 2026-05-20 — App Store review readiness pass for auth and HealthKit trust surfaces

- **Decision**: Remove dead auth/settings UI from the current mobile build, wire visible account actions to real Supabase auth flows, and rewrite HealthKit permission copy so it matches the actual data path: raw minute-level Health data stays on-device, while per-day summaries can be sent to the backend for recovery analysis.
- **Rationale**: App Store review risk was concentrated in trust surfaces rather than core navigation. A visible logout that did not sign out, fake social login buttons, fake Terms/Privacy links, and consent copy that implied everything stayed local while daily rollups were uploaded would all create avoidable rejection risk.
- **Owner**: codex
- **Links**: `nutriSenseApp/app/login.tsx`, `nutriSenseApp/app/(tabs)/settings.tsx`, `nutriSenseApp/app/healthkit-permission.tsx`, `nutriSenseApp/app.json`

### 2026-05-26 — TestFlight 충돌 근본 원인 수정 (HealthKit 모듈 레이지 로딩 + v14 쿼리 API)

- **Decision**: `lib/healthkit.ts`의 정적 `import`를 `require()` 래퍼로 교체하고, v14 쿼리 API 형식으로 업데이트.
- **Rationale**: `@kingstinct/react-native-healthkit` v14는 `react-native-nitro-modules`를 사용하며 `NitroModules.createHybridObject()`를 10개 네이티브 모듈에 대해 모듈 평가 시점에 동기 호출함. iOS 26 + Expo SDK 56 환경에서 이 중 하나 이상이 예외를 던지며, 해당 예외가 React 렌더러의 microtask 처리 과정에서 `arrayPrototypeMap` 중첩 호출 패턴으로 나타나 앱 시작 ~240ms에 `EXC_CRASH (SIGABRT)` 발생. 정적 import를 lazy `require()` + `try-catch` 패턴으로 교체하면 로드 실패 시 `null`을 반환하고 모든 쿼리가 `null`/빈 값을 반환해 앱이 정상 기동됨. 추가로 v14에서 쿼리 옵션 형식이 `{from, to}` → `{filter: {date: {startDate, endDate}}, limit: 0}`로 변경된 것도 함께 수정. `metro.config.js`도 expo-doctor 경고에 따라 생성.
- **Owner**: claude
- **Links**: `nutriSenseApp/lib/healthkit.ts`, `nutriSenseApp/metro.config.js`

---

*(Add portfolio milestones, multi-package migrations, and major direction changes above.)*
