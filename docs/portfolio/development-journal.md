# Development Journal

날짜별로 개발 과정, 의사결정, 문제 해결, 검증, 남은 부채를 기록한다. 원본 사실 로그는 `docs/product/portfolio-log.md`에 보존하고, 이 문서는 포트폴리오에 재사용할 수 있는 흐름과 근거를 요약한다.

## Entries

### 2026-05-20 - App Store review starts with trust surfaces, not features

- **Context**: The mobile app had enough product depth to demo, but several visible account and consent surfaces were still scaffold-grade. That is the kind of mismatch App Store review finds quickly: buttons that look real but do nothing, logout that only changes screens, and privacy copy that simplifies the data flow too far.
- **Decision**: Treat review readiness as a product-hardening pass. Remove dead login affordances, connect the visible password-reset and sign-out actions to real Supabase flows, replace hard-coded settings identity with the active session, and rewrite HealthKit consent text so it distinguishes raw on-device data from per-day summaries sent to the backend.
- **Implementation evidence**: `nutriSenseApp/app/login.tsx`, `nutriSenseApp/app/(tabs)/settings.tsx`, `nutriSenseApp/app/healthkit-permission.tsx`, `nutriSenseApp/app.json`.
- **Verification**: `nutriSenseApp` `npx jest __tests__/healthkit-permission.test.tsx __tests__/settings-tab.test.tsx __tests__/login.test.tsx --runInBand` passed. `npx tsc --noEmit` still fails in `nutriSenseApp/lib/healthkit.ts` because the native HealthKit query options are still typed against a pre-existing mismatched contract.
- **Portfolio angle**: Health products earn trust through precise behavior and precise wording. This pass is a good example of reducing store-review and privacy risk by aligning UI promises, consent copy, and actual backend data flow before polishing more features.

### 2026-05-13 - UI/UX clarification pass: hidden product progress made visible

- **Context**: Backend, Supabase, recovery history, and supplement adherence work had advanced, but the visible mobile app still felt mostly unchanged. The user feedback was that it was hard to tell what had improved or what was being built.
- **Decision**: Treat the next pass as product communication, not just styling. Home now explains the daily recovery read in concrete chunks; Health history exposes accumulated recovery/sync/no-wear data; Supplements summarizes stack/adherence state; empty/loading/error states share one visual pattern; Korean health copy is readable and conservative.
- **Implementation evidence**: commits `e262dd9`, `3e27ff0`, `74d0980`, `fd67bdf`, `f063829`; files `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/app/health-history.tsx`, `nutriSenseApp/app/(tabs)/supplements.tsx`, `nutriSenseApp/app/recent-state-capture.tsx`, `nutriSenseApp/components/shared/StateBlock.tsx`.
- **Verification**: `nutriSenseApp` `npx tsc --noEmit` clean; `git diff --check` clean for touched UI files.
- **Why it matters**: A health-adjacent product cannot rely on hidden infrastructure progress. The user needs to see what the app knows, what it does not know, and what action is safe to take next.
- **Portfolio angle**: Shows a pragmatic UX rescue pass: turning backend capability into visible user trust signals while preserving safety-copy constraints.

### 2026-05-11 - 라이브 시드: 실제 Apple Health 7년치(2,621일) 데이터를 원격 Supabase로 적재

- **Context**: 별도 PC에서 머지된 `seed-wearable-from-export.py` 워크플로(`docs/prompts/seed-wearable-from-export.md`)를 이 PC에서 그대로 실행. 모바일 회복 카드가 demo 폴백이 아니라 실제 사용자의 7년치 Apple Health 데이터로 분석되도록 만드는 게 목표.
- **Decision**: 문서를 verbatim 따라가되, 각 단계마다 사용자에게 분기점만 짧게 확인. 진행한 단계: (1) Discord 첨부로 받은 `apple-health-export-FULL.json` (1.3 MB / 2,621 rollups / 2019-03-04 ~ 2026-05-06)을 `nutriSenseApp/__tests__/fixtures/`에 배치(gitignored — `.gitignore` `apple-health-export-*.json` 패턴이 이미 보호). (2) `supabase db push --linked`로 미적용 마이그레이션 4건(sleep stages + HR 분포 컬럼, suggested_evidence_topics 컬럼, 30개 evidence card draft 시드, Garmin/export source CHECK 확장) 원격에 적용 — 모두 additive. (3) `auth.users`에서 데모 사용자 UUID 식별(`39197b8b-1301-40c6-8df7-162114f86f86` = `dugustjr98@gmail.com`). (4) dry-run으로 1,941 / 2,621일에 신호 존재 확인 + wire shape 검증. (5) `--truncate-existing`으로 2,621 행 PostgREST 배치(<=200) 업서트, 14배치 완료. (6) SQL 검증: `total_rows=2621, first_day=2019-03-04, last_day=2026-05-06, days_with_hrv=764` — 문서 reference와 정확히 일치.
- **Implementation evidence**: `nutriSenseApp/__tests__/fixtures/apple-health-export-FULL.json`(gitignored, 1.3 MB, 사용자별 데이터), `scripts/seed-wearable-from-export.py`(stdlib-only urllib + json, service_role + on_conflict=user_id,source,metric_date로 idempotent), live Supabase 프로젝트 `nutrient-sense` (`ypbzsfkhkvcjeyxpekbt`) `public.wearable_daily_metrics` 테이블, migrations 4건(`20260509000100`, `20260510000100`, `20260510000200`, `20260510000300`). 코드 변경 0건 — 순수 데이터 + 원격 DB state 변경.
- **Why it matters**: 모바일 홈탭 회복 카드가 28일 fixture / DEMO 폴백이 아니라 실제 7년 history 위에서 동작하기 시작. 분석기는 본인 baseline 대비 trend / variability / sleep stages / HR percentile을 진짜 데이터로 판단할 수 있게 됨. 또 evidence_cards 큐 34건이 같이 들어와서 분석기 출력 → 카드 retrieval pipeline도 실제 데이터로 트리거 가능. B010(native HealthKit dev build)이 풀리기 전에 이 시드 데이터로 demo·QA·portfolio 시연이 가능해졌다는 게 핵심.
- **Portfolio angle**: "외부 의존(native dev build)이 풀리기 전에 실제 사용자 데이터로 production-shape staging을 만들어 두는" 사례. service_role + idempotent upsert + per-user 데이터 gitignore 보호의 조합이 핵심 — 실 데이터를 원격으로 옮기되 git history에는 절대 남기지 않는 설계.

### 2026-05-11 - 제품 방향 재확인: active-user calibration · specificity-over-prescription · 상업화 게이트 deferred

- **Context**: 사용자가 "추천 + 먹지 마세요" 멘트를 넣어야 비즈니스 모델로 강하다고 제기. 반면 CLAUDE.md는 "AI must NOT — start/change/stop a medication, claim a supplement will improve a biometric" 명시. 한국 시장은 건강기능식품법 §18 §27에 따라 추천성 광고가 사전심의·형사처벌 영역이라 직접 처방형 톤은 규제·법적 리스크 큼.
- **Decision**: 추천형 모델로 피벗하지 않고, 기존 evidence-grounded 방향을 **두 축으로 sharpening**한다.
    1. **Active-user calibration** — 러너/사이클리스트/리프터 페르소나에 맞춰 톤 재조정. Apple Health 기본 "쉬어라" 톤을 명시적으로 counter-anchor. 능동적 사용자에게 정상 주간 부하로 인한 HRV 하락은 비정상이 아님을 새 카드 `normal_training_load_calibration`로 코드화.
    2. **Specificity-over-prescription** — "마그네슘 끊으세요" 대신 "마그네슘이 두 곳에서 380mg 합산, KDCA UL 350mg 근접"처럼 구체 수치 + UL/상호작용 규칙 + Evidence Library 카드로 무장. 처방어 한 글자 없이도 사용자 즉시 행동 가능한 강도 확보.
    상업화 추천 모델로 들어갈 만한 두 기능(약사 상담 매칭, curated 카드 marketplace)은 **first-open scope 밖, deferred**로 명시 — 비즈니스 모델 옵션으로 보존하되 지금은 미구현, 의료/약사법/식약처 인허가 트랙 별도 검토 필요.
- **Implementation evidence**: `CLAUDE.md` Product Definition에 "Active-user calibration" + "Power comes from specificity, not from prescription" 두 단락 추가. `docs/product/evidence-library.md`에 active-user pattern card 8종 백로그 추가 (`training_overload_magnesium`, `endurance_iron_low_hrv`, `elevated_rhr_dehydration_electrolytes`, `poor_sleep_protein_timing_active_users`, `consecutive_hard_days_glycogen_recovery`, `respiration_elevated_training_recovery`, `normal_training_load_calibration`, `subjective_fatigue_vs_objective_signals_mismatch`) + "Pattern → card retrieval mapping" 표 신설. `docs/product/portfolio-log.md` 2026-05-11 엔트리.
- **Why it matters**: 안전 규칙을 지키면서도 "강한 가치"를 잃지 않는 톤의 합의가 잡혔다. 사용자 입장에서 "검토해보세요" 한 줄보다 "지금 스택에 X가 두 곳에서 합산되어 UL 근접"이 행동 가능성과 신뢰도 모두 높다. 또 능동적 사용자 페르소나는 일반 wellness 앱과의 차별점 — Apple Health/Whoop/Oura 모두 sedentary 톤을 default로 두는데 NUTRISENSE는 그것에 안티-anchor를 의도적으로 박는다.
- **Portfolio angle**: "AI 안전 가이드라인을 단순히 따르는 게 아니라, 안전 톤이 약함이 아니라 강함이 되도록 설계한" 사례. 처방형으로 가지 않는 결정에는 한국 식약처/약사법 규제 분석을 곁들였다는 점에서 *규제 인지형 제품 설계 (regulation-aware product design)*의 한 예로도 쓸 수 있다. 상업화 게이트(약사 매칭·curated 카드 마켓플레이스)를 즉흥적으로 안 만들고 deferred로 명시한 것 역시 scope 관리 사례.

### 2026-05-11 - Wearable 파이프라인 5개 gap 일괄 정리: mock provider → sync → live recovery UI → e2e → HealthKit 래퍼

- **Context**: 같은 날 오전 감사에서 wearable 파이프라인이 사실상 "백엔드는 production-ready인데 모바일 입력 경로가 전혀 안 이어진 상태"임을 확인했다. B010(native dev build)이 유일한 차단 요인처럼 보였지만, 실제 병목은 native 빌드가 아니라 "추상화 인터페이스는 깔렸는데 그 위에 mock provider도, sync도, recovery UI도, e2e 검증도 없는" 배선 갭이었다. 사용자가 "내실을 다지자"고 한 흐름.
- **Decision**: 신규 기능을 더 얹기 전에 5개 gap을 순차로 닫는다. 각각 별도 commit으로 단위화해서 nutrisenseapp의 Jest 라인업이 단계별로 늘어나는 걸 보장한다.
    1. `MockWearableProvider` (commit 2588f92) — deterministic synthetic rollup. 인접 일자에서 RHR이 한 버킷에 묶이던 hash collision은 murmur3-style finalizer로 해결. balanced/strained/fresh 세 시나리오로 분석기 출력을 그대로 흔들 수 있도록 했다.
    2. `lib/wearable/sync.ts` + `postWearableRollups` (commit 81403a6) — rich mobile `DailyRollup` → slim backend wire shape 변환 + <=90-rollup 배치. DB `CHECK (source IN ('apple_health'))` 제약을 존중해 모든 provider id를 `'apple_health'`로 wire에 매핑(원본 provider id는 telemetry용으로 rollup 안에 보존). 마이그레이션 회피.
    3. `useRecoveryToday` + `recovery-display` + 홈 탭 재배선 (commit 549ef3b) — 하드코딩된 `82/100`을 deterministic 분석기 결과로 교체. CLAUDE.md "절대 fabricated number 노출 금지" 규칙에 맞춰 숫자 자체를 없애고 한글 상태 라벨(프레시/균형/부담/데이터 부족/데이터 없음) + uncertainty pill(참고용/신뢰도 낮음)로 대체했다.
    4. e2e 골든 테스트 (commit 68fd5db) — `global.fetch` spy로 mock provider → sync POST → analyze POST → today GET → UI 매핑까지 한 번에 잠금. URL/메서드/JSON body/Bearer 헤더를 모두 단언. Jest `setupFiles`에 `EXPO_PUBLIC_BACKEND_API_URL` 주입 헬퍼(`__tests__/jest.env.ts`)를 추가해 모듈 최상단 env 읽기가 ES-module hoisting과 싸우지 않게 했다.
    5. `apple-healthkit-provider` wrapper (commit ffc9605) — 기존 `lib/healthkit.ts` 브릿지를 `WearableProvider` 인터페이스로 노출. B010이 풀리면 `lib/healthkit.ts`의 두 TODO 함수 본문만 교체하면 sync/recovery 경로가 그대로 살아 움직인다.
- **Implementation evidence**: commits `2588f92`, `81403a6`, `549ef3b`, `68fd5db`, `ffc9605` on `origin/main`. `nutriSenseApp/lib/wearable/providers/{mock-provider,apple-healthkit-provider}.ts`, `nutriSenseApp/lib/wearable/sync.ts`, `nutriSenseApp/hooks/useRecoveryToday.ts`, `nutriSenseApp/lib/recovery-display.ts`, `nutriSenseApp/app/(tabs)/index.tsx`, `nutriSenseApp/__tests__/{mock-provider,wearable-sync,useRecoveryToday,recovery-display,wearable-e2e,apple-healthkit-provider}.test.ts*`, `docs/product/healthkit-dev-build.md`(2026-05-11 update). Jest 22 / 160 → 29 / 233. tsc clean.
- **Why it matters**: native 빌드 같은 외부 의존이 진행을 멈춰 세우기 전에 client-side 배선을 미리 깔아 두면, 외부 의존이 풀릴 때까지 mock으로 분석기·UI·테스트가 그대로 굴러간다. 또 fabricated `82/100`을 deterministic 분석기 결과로 교체한 건, 의료 인접 제품에서 "그럴듯한 숫자가 보이면 사용자는 의미를 부여한다"는 가장 흔한 신뢰 사고를 사전에 막은 것이다.
- **Portfolio angle**: "B010 같은 단일 외부 의존이 풀릴 때까지 기다리는 대신, downstream 계약과 mock provider로 모바일 입력 경로를 먼저 완성해 두는" 아키텍처 + 테스트 전략 사례. fabricated number 제거는 CLAUDE.md 규칙을 production code에 그대로 박아 둔 안전 설계 사례로도 쓸 수 있다.

### 2026-05-11 - Provider-agnostic wearable 모델과 Apple Health export 인벤토리 도구

- **Context**: 2026-05-04 pivot 이후 recovery analyzer, evidence library, AI assistant까지 라이브 스트림은 연결됐지만 wearable 입력은 사실상 B010(Native HealthKit dev build) 하나에만 의존하고 있었다. B010이 풀리기 전까지 실제 사용자 데이터로 e2e를 검증할 길이 없었고, downstream(분석기/AI)는 HealthKit 형태에 묵시적으로 결합되어 있어 다른 provider(JSON/XML export, Garmin)를 끼우려면 코드 분기가 늘어날 위험이 컸다.
- **Decision**: `DailyRollup`을 모든 provider가 normalize해야 하는 단일 per-day 형태로 정의하고, `WearableProvider` interface(`isAvailable` / `requestPermissions` / `fetchDailyRollups`)를 분석기와 UI가 의존하는 유일한 진입점으로 설정했다. HealthKit native, Apple Health JSON export, Apple Health export.xml, 향후 Garmin Connect API, 테스트용 mock 모두 같은 `DailyRollup`을 반환한다. 필드는 모두 nullable로 두고 `MissingDataWarning` 코드로 누락 사유를 명시한다 — 0과 null을 구분해서 recovery 신뢰도를 낮추는 신호를 잃지 않게 했다. 또한 `analyze-apple-health-export.py`로 export.xml(잠재적 1GB+)을 streaming iterparse + `elem.clear()`로 훑어 <200KB JSON 요약만 남기는 사전 검사 도구를 추가했다 — 원본 XML이 LLM context에 직접 들어가지 않게 하기 위한 워크플로 가드다.
- **Implementation evidence**: `nutriSenseApp/lib/wearable/types.ts`, `nutriSenseApp/lib/wearable/provider.ts`, `nutriSenseApp/lib/wearable/index.ts`, `nutriSenseApp/__tests__/wearable-types.test.ts`(헬퍼 + 구조적 conformance 잠금), `nutriSenseApp/scripts/analyze-apple-health-export.py`, 커밋 b141e99 + c5f4c5c
- **Why it matters**: 건강 데이터 제품은 단일 device/provider에 묶이면 사용자 폭과 검증 경로가 동시에 좁아진다. provider-agnostic 모델로 두면 native HealthKit이 아직 안 풀려도 export 파일이나 mock fixture로 분석기/AI까지 가는 라이브 경로를 만들 수 있고, 새 provider가 들어와도 downstream에 변경이 전파되지 않는다. nullable + warning code 방식은 "데이터 없음"을 0으로 깔지 않아 분석기가 잘못된 자신감으로 결론 내지 않도록 막는다.
- **Portfolio angle**: "B010 같은 외부 의존(native dev build)이 진행을 멈춰 세우기 전에, downstream contract를 추상화해 입력 경로를 다변화한" 아키텍처 판단 사례. 안전 중심 제품에서 provider별 누락 데이터를 `null` + warning 코드로 명시한 점도 "AI가 deterministic analyzer + 명시적 불확실성 위에서만 말하게 한다"는 제품 안전 원칙과 일관된다.

### 2026-05-06 - 기존 portfolio-log 큐레이터 마이그레이션

- **Context**: 기존 `docs/product/portfolio-log.md`에는 2026-04-11 프로젝트 OS 초기화부터 2026-05-06 Portfolio Curator 추가까지의 제품/하네스/기술 결정이 누적되어 있었다. 하지만 포트폴리오 관점에서는 날짜별 로그만으로는 제품 판단, 기술 선택, 문제 해결 흐름을 재사용하기 어렵다.
- **Decision**: 기존 로그를 원본으로 유지하고, 주요 흐름을 `development-journal.md`, `idea-bank.md`, `technology-map.md`, `case-study-outline.md`에 재분류했다.
- **Implementation evidence**: `docs/product/portfolio-log.md`, `docs/portfolio/development-journal.md`, `docs/portfolio/idea-bank.md`, `docs/portfolio/technology-map.md`, `docs/portfolio/case-study-outline.md`
- **Why it matters**: 앞으로 포트폴리오를 작성할 때 단순 변경 내역이 아니라 "왜 이 제품 방향을 잡았는지", "어떤 기술 문제를 해결했는지", "어떤 검증을 거쳤는지"를 바로 꺼내 쓸 수 있다.
- **Portfolio angle**: 개발 로그를 감사 기록과 스토리 재료로 분리한 사례. AI 에이전트 협업 프로젝트에서도 지속 가능한 기록 체계를 설계했다는 점을 보여준다.

### 2026-05-06 - Portfolio Curator harness added

- **Context**: NUTRISENSE는 Claude Code, OpenAI Codex, Gemini CLI가 같은 저장소에서 병렬로 작업하는 multi-tool harness를 사용한다. 기존에는 `docs/product/portfolio-log.md`가 제품/하네스 변경의 사실 로그 역할을 했지만, 나중에 포트폴리오나 기술 회고로 옮길 수 있는 "왜 이렇게 만들었는가"의 재료는 별도 구조가 없었다.
- **Decision**: `Portfolio Curator` 역할을 추가하고, 사실 로그와 포트폴리오 큐레이션 문서를 분리했다. `docs/product/portfolio-log.md`는 append-only 감사 로그로 유지하고, `docs/portfolio/*`는 제품 아이디어, 기술 선택, 아키텍처 결정, UX 판단, 문제 해결 과정을 한국어로 누적하는 공간으로 정의했다.
- **Implementation evidence**: `docs/harness/portfolio-curator.md`, `.claude/agents/portfolio-curator.md`, `docs/portfolio/README.md`, `docs/portfolio/development-journal.md`, `docs/portfolio/idea-bank.md`, `docs/portfolio/technology-map.md`, `docs/portfolio/case-study-outline.md`
- **Why it matters**: 기능 개발 결과만 남기면 나중에 포트폴리오에서 중요한 판단 근거가 사라진다. 이 하네스는 여러 AI 에이전트가 같은 기준으로 개발 맥락을 남기게 하여, 제품 방향과 기술 선택의 연속성을 보존한다.
- **Portfolio angle**: "AI 에이전트 여러 개를 단순 병렬로 쓰는 것이 아니라, 공유 문서/상태/역할/포트폴리오 로그로 운영 가능한 개발 시스템을 설계했다"는 사례로 확장할 수 있다.

### 2026-05-13 - Wearable source dedupe and sync visibility

- **Context**: B021 showed two operational gaps: duplicate wearable sources for the same day could feed recovery analysis unpredictably, and users could not see stale sync or no-wear gaps even though the tables already stored the signals.
- **Decision**: Make backend source selection deterministic by choosing same-day rows by signal completeness, then source priority (`apple_health > garmin > apple_health_export_xml`). Extend the Health history screen with sync status and no-wear day visibility.
- **Implementation evidence**: `backend-api/app/services/recovery_service.py`, `backend-api/tests/test_recovery_service.py`, `nutriSenseApp/hooks/useHealthHistory.ts`, `nutriSenseApp/app/health-history.tsx`
- **Verification**: backend recovery service tests 19 passed; mobile TypeScript clean.
- **Why it matters**: Recovery reads should not depend on database row ordering when multiple devices report the same day. Users also need to see when missing data is a device/sync gap rather than a body-state signal.
- **Portfolio angle**: Shows a pragmatic reliability improvement: source conflict resolution and transparency for missing wearable data without waiting for the native HealthKit milestone.

### 2026-05-13 - Health history and supplement adherence ledger

- **Context**: B020 tracked a product maturity gap where recovery, wearable, and subjective-state history accumulated but was not visible, while supplement stack `active` state was being used as a proxy for actual daily intake.
- **Decision**: Add a separate `supplement_adherence_logs` ledger, richer supplement metadata on `supplement_logs`, OCR label image retention, and a mobile `health-history` surface instead of overloading existing stack rows.
- **Implementation evidence**: `supabase/migrations/20260513000200_b020_history_adherence.sql`, `supabase/migrations/20260513000300_b020_supplement_log_rpc_metadata.sql`, `nutriSenseApp/app/health-history.tsx`, `nutriSenseApp/hooks/useSupplementAdherenceToday.ts`, `nutriSenseApp/hooks/useHealthHistory.ts`, `backend-api/app/services/supplement_service.py`
- **Verification**: backend targeted pytest 31 passed, mobile TypeScript clean, live Supabase verification 55/55 checks passed.
- **Why it matters**: Longitudinal recovery value and adherence features need an audit-friendly daily record. This also unlocks future reminder/streak logic without confusing "this is in my stack" with "I took this today."
- **Portfolio angle**: Shows the transition from MVP data capture to operational product memory: history visibility, editability, and a normalized event ledger that supports later habit mechanics.

### 2026-05-05 - Recovery + Evidence + Mobile test precision pass

- **Context**: 2026-05-04 pivot 이후 recovery stream, Evidence Library, AI Condition Assistant, HealthKit/mobile scaffold가 한 번에 확장되면서 테스트 부채가 커졌다.
- **Decision**: backend service/route/AI branch test, live persona e2e, mobile Jest setup, HealthKit module extraction, OCR/recent-state/profile/result-summary 테스트를 순차적으로 보강했다.
- **Implementation evidence**: `backend-api/tests/test_evidence_service.py`, `backend-api/tests/test_recovery_service.py`, `backend-api/tests/test_routes_recovery.py`, `backend-api/tests/test_ai_service_recovery.py`, `nutriSenseApp/__tests__/`, `nutriSenseApp/lib/healthkit.ts`, `nutriSenseApp/lib/profile-utils.ts`, `nutriSenseApp/lib/result-summary-utils.ts`
- **Why it matters**: 건강/보충제 인접 제품은 "동작한다"보다 "잘못된 안전 문구나 분석 drift가 테스트로 잡힌다"가 더 중요하다. 특히 result-summary의 medical-safe copy branch를 순수 함수로 분리하고 30개 테스트로 잠근 점은 신뢰성 근거가 된다.
- **Portfolio angle**: 사용자의 테스트 깊이 지적을 계기로, 모바일/백엔드/AI persistence까지 검증 범위를 넓힌 사례. 남은 debt도 로그에 명시해 신뢰도를 높였다.

### 2026-05-05 - Live recovery stream and Evidence-grounded AI

- **Context**: wearable/recovery/evidence schema와 recovery analyzer가 파일로 구현된 뒤, 실제 Supabase와 AI assistant 경로까지 이어지는 검증이 필요했다.
- **Decision**: Supabase migrations를 live project에 적용하고, 28일 synthetic rollup 기반 recovery analyze -> today fetch -> AI explain e2e를 검증했다. Evidence Library는 reviewed card만 AI에 들어가도록 gated retrieval을 적용했다.
- **Implementation evidence**: `supabase/migrations/20260504000100_wearable_recovery_schema.sql`, `supabase/migrations/20260504000200_evidence_review_schema.sql`, `supabase/migrations/20260504000300_ai_assistant_sessions.sql`, `backend-api/app/recovery/`, `backend-api/app/services/evidence_service.py`, `backend-api/app/services/ai_service.py`, `backend-api/app/api/routes/recovery.py`
- **Why it matters**: AI가 직접 건강 판단을 만들지 않고 deterministic recovery analyzer와 reviewed evidence card를 설명하는 구조가 실제 route와 persistence까지 연결됐다.
- **Portfolio angle**: "AI assistant를 analyzer가 아니라 evidence-grounded explanation layer로 제한했다"는 제품 안전/아키텍처 판단을 보여준다.

### 2026-05-04 - Product direction pivot to recovery + supplement-stack assistant

- **Context**: 초기 방향은 multilingual OCR supplement label assistant에 가까웠다. 하지만 OCR 자체는 차별화가 약하고, 사용자의 실제 니즈는 wearable recovery data와 supplement stack을 함께 해석하는 데 있었다.
- **Decision**: NUTRISENSE를 Apple Health / Apple Watch-first recovery + supplement-stack assistant로 재정의했다. OCR은 supplement stack 입력을 빠르게 하는 sub-feature로 낮추고, AI assistant는 curated Evidence Library와 pharmacist/expert review gate를 받는 AI Condition Assistant로 확장했다.
- **Implementation evidence**: `CLAUDE.md`, `AGENTS.md`, `docs/product/product-vision.md`, `docs/product/wearable-recovery-spec.md`, `docs/product/evidence-library.md`, `docs/product/pharmacist-review.md`, `.claude/agents/wearable-data-agent.md`, `.claude/agents/recovery-analysis-agent.md`, `.claude/agents/evidence-agent.md`, `.claude/agents/pharmacist-review-agent.md`
- **Why it matters**: 기존 OCR/normalization 자산을 버리지 않고 제품 정체성을 더 강한 daily retention 흐름으로 이동했다. "오늘의 몸 상태"를 매일 열 이유로 만들고, supplement stack은 그 설명의 일부가 된다.
- **Portfolio angle**: 기능 자산을 유지하면서 제품 포지셔닝을 pivot한 사례. 제품 전략, 정보 구조, 에이전트 라우팅, 데이터 모델이 함께 바뀐 결정이다.

### 2026-05-04 - Multi-tool harness alignment

- **Context**: Claude Code, Codex, Gemini CLI가 같은 저장소에서 작업하면서 지침, skill, state, portfolio log가 도구별로 갈라질 위험이 있었다.
- **Decision**: `docs/contributor-principles.md`를 공통 원칙으로 두고, `docs/product/harness-multi-tool.md`와 `.gemini/`, `.codex/skills/*` stubs, shared `.claude/state/*` 구조를 통해 single source of truth를 만들었다.
- **Implementation evidence**: `docs/contributor-principles.md`, `docs/product/harness-multi-tool.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.gemini/`, `.codex/skills/`
- **Why it matters**: 프롬프트만으로는 여러 에이전트의 작업 맥락을 유지하기 어렵다. 공유 상태와 역할 라우팅, phase gate, portfolio log를 둔 점이 실제 운영 가능한 하네스가 된다.
- **Portfolio angle**: "AI 도구를 많이 쓴다"가 아니라 "AI 도구들이 같은 운영 체계에서 협업하도록 설계했다"는 엔지니어링 사례다.

### 2026-05-03 - Launch readiness, security, quota, provider split

- **Context**: Gemini 2.5 Flash free tier가 실제로는 20 RPD로 관측되면서 OCR 테스트, AI explain, translation batch가 같은 quota를 소모하는 문제가 드러났다. 동시에 launch readiness를 위해 dependency/security, medical review checklist, OCR corpus harness, analysis matrix가 필요했다.
- **Decision**: text AI assistant provider를 Groq Llama 3.3 70B로 전환하고 OCR은 Gemini 2.5 Flash에 유지했다. `pip-audit`, mobile `npm audit`, medical review checklist, OCR corpus manifest, 5 persona x 5 product analysis matrix를 추가했다.
- **Implementation evidence**: `backend-api/app/services/ai_service.py`, `backend-api/app/config.py`, `backend-api/requirements.txt`, `docs/product/medical-review-checklist.md`, `docs/product/security-scan-2026-05-03.md`, `backend-api/tests/fixtures/ocr_corpus/`, `backend-api/tests/fixtures/analysis_matrix.json`
- **Why it matters**: AI provider는 기능 품질뿐 아니라 quota, latency, 비용, 테스트 가능성의 문제다. OCR과 assistant generation을 분리해 각 provider의 장점을 쓰고, launch gate를 테스트/보안/리뷰 기준으로 구체화했다.
- **Portfolio angle**: 외부 AI API quota 제약을 실제 운영 제약으로 보고 provider split과 검증 하네스를 설계한 사례.

### 2026-05-02 - Rules, demographic analysis, catalog/i18n expansion, doc drift cleanup

- **Context**: profile DOB/gender는 DB에 있었지만 API/mobile/analysis path가 이어지지 않았고, deterministic rules는 launch-priority nutrient coverage가 부족했다. 동시에 catalog와 docs가 실제 구현을 따라가지 못하는 drift가 있었다.
- **Decision**: profile demographics API/mobile path를 연결하고, analysis engine에 age/sex-aware threshold resolution을 추가했다. Vitamin A, B-complex, iodine/selenium/copper/vitamin E/K2 등 rules coverage를 20 nutrients로 확장했다. DSLD 기반 catalog enrichment와 KR/JP/CN alias translation batch, localized canonical display, docs drift cleanup도 진행했다.
- **Implementation evidence**: `backend-api/app/services/analysis_service.py`, `backend-api/app/analysis/engine.py`, `backend-api/app/analysis/rules/1.0.0-kdca.json`, `backend-api/app/analysis/rules/1.0.0-nih.json`, `backend-api/app/analysis/rules/1.0.0-cns.json`, `backend-api/app/analysis/rules/1.0.0-mhlw.json`, `nutriSenseApp/app/profile-setup.tsx`, `backend-api/app/services/normalization.py`, `docs/product/pre-launch-strategy-plan.md`
- **Why it matters**: supplement analysis는 개인 프로필과 source-specific threshold 없이는 안전하게 동작하기 어렵다. catalog/alias 확장은 OCR 입력 품질을 높이고, docs drift cleanup은 다음 에이전트가 잘못된 전제로 작업하는 위험을 줄였다.
- **Portfolio angle**: 데이터 모델, 규칙 엔진, multilingual normalization, 문서 운영을 함께 정리한 launch-readiness 사례.

### 2026-05-01 - Reliability audit and DB-backed normalization

- **Context**: 사용자가 "translation이 안 된다", "모든 ingredient가 포함으로만 보인다", "everything is failing" 같은 문제를 보고했다. 실제로 profile/AI/report endpoint 500, AI token truncation, analysis_results FK 누락, matcher false positive가 있었다.
- **Decision**: backend e2e audit를 통해 500-class regression을 제거하고, normalization matcher를 live DB-backed lookup으로 바꿨다. fuzzy threshold를 0.60에서 0.88로 올리고, canonical name을 response에 싣고, parenthetical fallback을 추가했다. Gemini OCR output token도 4096으로 늘리고, dev tunnel은 ngrok-free에서 cloudflared로 전환했다.
- **Implementation evidence**: `backend-api/app/services/profile_service.py`, `backend-api/app/services/ai_service.py`, `backend-api/app/services/report_service.py`, `backend-api/app/services/normalization.py`, `backend-api/app/services/ocr_service.py`, `backend-api/app/services/gemini_extractor.py`, `backend-api/start.bat`
- **Why it matters**: 제품의 핵심 신뢰는 OCR 이후 ingredient가 정확히 canonical로 매핑되는 데 있다. 작은 fixture와 낮은 fuzzy threshold는 실제 라벨에서 위험한 오분류를 만들 수 있었다.
- **Portfolio angle**: 사용자의 문제 보고를 계기로 시스템 전체를 audit하고, root cause를 데이터/threshold/API/persistence 계층별로 나눠 해결한 사례.

### 2026-04-28 - Autonomous core loop, seed consolidation, remote DB connectivity

- **Context**: 초기 scaffold 이후 analysis rules, multilingual aliases, e2e pipeline이 부족했고 Supabase remote DB 적용 경로도 정리되지 않았다.
- **Decision**: autonomous core-logic loop로 per-life-stage analysis thresholds, multilingual ingredient resolution, e2e pipeline test를 연속 구현했다. Supabase seed directory를 CLI 기본 경로에 맞춰 `seed/`로 정리하고, remote DB direct hostname 대신 Supabase pooler URL을 사용했다.
- **Implementation evidence**: `backend-api/app/analysis/rules/1.0.0.json`, `supabase/seed/ingredient_aliases_core.sql`, `supabase/seed/supplements_catalog_seed.sql`, `backend-api/tests/test_pipeline_e2e.py`, `supabase/.temp/pooler-url`
- **Why it matters**: 핵심 분석/정규화 loop가 없으면 photo-first flow가 화면만 있고 제품 기능은 동작하지 않는다. seed apply 경로를 정리한 것도 재현 가능한 DB 운영의 기본이다.
- **Portfolio angle**: 사용자 승인 없이 무작정 범위를 넓힌 것이 아니라, guardrail을 두고 core blocker만 순차적으로 해결한 autonomous development 사례.

### 2026-04-27 - Project recovery and Gemini OCR VLM adoption

- **Context**: 프로젝트 파일 일부가 유실되어 Expo config, Supabase migration, backend tests, shared components가 깨졌고, 기존 OCR은 Google Vision + regex 중심이었다.
- **Decision**: Codex session history에서 missing files를 복구하고, OCR Stage 1을 Gemini 2.5 Flash VLM primary + Vision fallback 구조로 바꿨다. Expo prerender 문제는 Supabase auth storage를 platform-aware로 바꾸어 해결했다.
- **Implementation evidence**: `nutriSenseApp/package.json`, `nutriSenseApp/app.json`, `supabase/migrations/20260421000100_profiles_pregnancy_allergies.sql`, `backend-api/app/services/gemini_extractor.py`, `backend-api/app/services/ocr_service.py`, `nutriSenseApp/lib/supabase.ts`
- **Why it matters**: 프로젝트 복구는 개발 지속성을 회복했고, Gemini VLM 도입은 multilingual label layout을 regex보다 강하게 처리할 수 있게 했다.
- **Portfolio angle**: 손상된 프로젝트를 복구하고, OCR provider architecture를 primary/fallback 구조로 재설계한 사례.

### 2026-04-11 - Project OS and backend/supabase scaffold

- **Context**: NUTRISENSE는 product intent, architecture boundaries, agent roles, skills, portfolio log가 없는 상태에서 시작했다.
- **Decision**: `docs/product/` canon, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/*`, `.claude/skills/*`, `.codex/skills/*`를 만들고, OCR provider를 Google Cloud Vision API로 결정했다. FastAPI backend와 Supabase migrations/RLS scaffold도 시작했다.
- **Implementation evidence**: `docs/product/`, `AGENTS.md`, `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, `.codex/skills/`, `backend-api/`, `supabase/`
- **Why it matters**: 기능 구현 전 제품/에이전트 운영 체계를 먼저 만든 것이 이후 multi-tool harness와 portfolio log의 기반이 됐다.
- **Portfolio angle**: 단순 앱 개발이 아니라, 제품 개발과 AI agent 협업을 위한 project operating system을 먼저 구축한 사례.
