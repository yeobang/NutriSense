# Session brief — NUTRISENSE
<!-- 
  이 파일은 모든 세션(Claude Code, Codex, 오케스트레이터)이 가장 먼저 읽어야 하는 파일입니다.
  어느 에이전트든 이 파일 하나로 지금 상태를 파악할 수 있어야 합니다.
  Update: 매 작업 완료 후 project-state.json과 함께 업데이트 (CLAUDE.md working agreement #10)
-->

## 실제 진행 상태 (2026-04-28 기준)

| 패키지 | 상태 |
|--------|------|
| 백엔드 API (`backend-api/`) | Phase 2 거의 완료 — OCR/분석/AI 라우트 + per-life-stage 분석 엔진 + 4-language 정규화 |
| 모바일 (`nutriSenseApp/`) | Phase 3 진행 중 — 스캔→결과요약→저장 + 프로필 건강 정보 단계 |
| Supabase | Phase 2 진행 중 — 마이그레이션 + 시드 파일 모두 작성됨, DB 적용 필요 |
| QA | 미시작 |

**공식 페이즈**: Phase 2 in_progress, exit gate에 가까움  
**Phase 1 exit gate**는 공식 통과 안 했지만 모든 체크리스트 충족됨.  
Phase 3 모바일 일부 선행 구현 — 의도적 결정.

---

## 마지막으로 완료한 작업 (2026-04-28)

**자율 모드 4사이클 완료** (commits a81b210, 11419b0, 2b2a8a6, 26d2a2a)

**Cycle 1 — 상태 파일 동기화 (a81b210)**
- B003 → R009 (POST /v1/ai/explain 04-27 출시)
- B002, B008 description 좁힘
- session-brief / current-phase / project-state / portfolio-log 갱신

**Cycle 2 — Per-life-stage 분석 엔진 (11419b0)**
- `backend-api/app/analysis/rules/1.0.0.json` 신규: 8개 영양소 × 6 life_stage (child/teen/adult/senior/pregnant/lactating). 출처 KDCA bootstrap, status="provisional_bootstrap"
- `classify_nutrients(..., profile_context)` 시그니처 확장 — pregnancy_status가 life_stage를 override
- 기존 버그 수정: service의 4→6 tuple unpack, preview의 잘못된 _gate unpack
- 32개 엔진 테스트 통과 (5개 신규: per_life_stage 검증)

**Cycle 3 — 4-language 정규화 (2b2a8a6)**
- `CATALOG_FIXTURE` 재구조화: aliases_by_lang.{en,ko,ja,zh} — 8개 영양소
- match_catalog: 공백 정규화 + exact-match fast path (confidence 1.0)
- `supabase/seeds/ingredient_aliases_core.sql` 신규: 8개 supplements_catalog row + ~110개 ingredient_aliases row (idempotent)
- 44개 정규화 테스트 통과 (10개 신규 다국어)

**Cycle 4 — E2E 파이프라인 통합 (26d2a2a)**
- `backend-api/tests/test_pipeline_e2e.py` 신규: 17개 시나리오
- 4언어 라벨 → 동일 catalog_ids로 정규화 → 동일 분류 결과
- 같은 한국어 라벨 → adult Iron keep / pregnant adult Iron consider_adding (RDA 14→27)
- senior Calcium UL 2000 < adult 2500 (동일 입력 다른 결과)
- 한·영 혼합 스택의 DUPLICATE_NUTRIENT 검출
- ingredient regex 단일 CJK 문자 허용 (鉄, 铁, 钙)
- rules JSON aliases에 4언어 추가 → 엔진 다국어 lookup 직접 가능
- supplements/log 라우트 stale "deferred/NotImplementedError" 제거 (서비스는 이미 RPC 경유 활성)

**테스트 합계**: 227 unit tests pass (auto-rejection pre-existing 7개 401-vs-403만 실패)

---

## 다음으로 해야 할 작업 (우선순위 순)

### 사람 결정 필요 (자율 모드 스킵 — 이대로면 진행 불가)
1. **B004** — 백엔드 배포 타겟 (Vercel / Fly / Render 등)
2. **B005** — rules/1.0.0.json provisional_bootstrap 상태 해제 (KDCA vs NIH 정식 선택)

### 원격 적용 필요 (사람 검토 후)
3. **B002 잔여** — 마이그레이션 + 시드 SQL 적용 + supabase-schema-guard 검증
   ```bash
   supabase db push --linked
   psql "$DATABASE_URL" -f supabase/seeds/ingredient_aliases_core.sql
   ```

### 모바일 (Phase 3)
4. **B008 잔여** — recent-state 캡처 화면 (피로/수면/스트레스/속불편 토글). 프로필 건강 정보 단계는 04-27에 완료
5. **결과 화면이 interaction_warnings + cost_insights 표시하도록 갱신** (백엔드는 이미 반환)

### 점진 개선 (자율 가능)
6. **B006 후속** — ingredient_aliases에 영양소 50+ 추가 큐레이션 (MVP 8개로 launch 가능)
7. **integration test 살리기** — `tests/integration/test_supabase_persistence.py`의 `create_supabase_service_client` import 에러 수정
8. **Auth-rejection 7개 테스트 정리** — FastAPI HTTPBearer는 토큰 없을 때 403 반환이 기본. 테스트가 401 기대 → 403 정정 또는 auto_error=False

---

## 절대 건드리지 말 것

| 금지 사항 | 이유 |
|-----------|------|
| rules/1.0.0.json의 provisional_bootstrap 상태 해제 | B005 미해결 — 정식 KDCA/NIH 선택 전까지 bootstrap 유지 |
| supplement_logs 직접 쓰기 (리뷰 게이트 우회) | pipeline-contract.md Rule 6 위반 |
| AI 사용자 노출 카피 변경 | `.claude/skills/safety-copy-review/SKILL.md` 통과 전 불가 |
| Analysis Agent에서 LLM 호출 | pipeline-contract.md Rule 2 위반 |
| 원격 Supabase에 migration + seed 직접 적용 | 자율 모드 가드레일 (사람 검토 필요) |

---

## 열린 블로커 요약

전체 내용: `.claude/state/blockers.json`

| ID | 심각도 | 설명 | 담당 |
|----|--------|------|------|
| B002 | blocking | 마이그레이션 + 시드 DB 적용 + 검증만 남음 | supabase-data |
| B004 | blocking | 백엔드 배포 타겟 미결정 | portfolio-ops |
| B005 | blocking | 분석 기준값 데이터 소스 정식 선택 (KDCA vs NIH) | analysis-engine |
| B006 | non_blocking_for_mvp | 핵심 8개 영양소 시드 완료 (04-28). 추가 50+은 launch 후 | normalization-agent |
| B008 | blocking | 최근 상태 캡처 화면 미구현 (프로필 건강 정보 단계는 완료) | mobile-ui |
| ~~B003~~ | ~~resolved~~ | ~~AI 라우트~~ R009 — 2026-04-27 해결 | — |
| ~~B007~~ | ~~resolved~~ | ~~두 번 스캔 화면~~ 2026-04-23 해결 | — |

---

## 구현된 API 엔드포인트 (현재 동작 중)

```
POST /v1/ocr/normalize        → OCR + 파싱 + 정규화 (Stage 1-3, 4-language)
POST /v1/supplements/log      → 스택에 저장 (RPC 경유, 활성)
POST /v1/analysis/run         → 전체 스택 결정론적 분석 (life_stage-aware)
GET  /v1/analysis/:id         → 분석 결과 폴링
POST /v1/analysis/preview     → 후보 제품 미리보기 분석 (life_stage-aware)
POST /v1/ai/explain           → AI 어시스턴트 (claude-sonnet-4-6)
GET  /health                  → 헬스체크
```

분석 엔진 입력에 profile_context 자동 주입: `_fetch_profile_context(supabase, user_id)`가 profiles 테이블에서 life_stage + pregnancy_status 읽어 엔진에 전달.

---

## 핵심 파일 위치

```
하네스
  .claude/state/session-brief.md   ← 지금 이 파일 (가장 먼저 읽기)
  .claude/state/current-phase.json ← 공식 페이즈 상태
  .claude/state/blockers.json      ← 열린 블로커 목록
  .claude/state/project-state.json ← 도메인별 진행 상태

코어 로직 (자율 모드에서 작업)
  backend-api/app/analysis/rules/1.0.0.json    ← 8 영양소 × 6 life_stage RDA/UL + 다국어 aliases
  backend-api/app/analysis/engine.py           ← profile_context-aware classify_nutrients
  backend-api/app/services/normalization.py    ← 4-language CATALOG_FIXTURE
  backend-api/app/services/analysis_service.py ← profile fetch + 엔진 호출
  backend-api/tests/test_pipeline_e2e.py       ← 4-language E2E 통합 테스트
  supabase/seeds/ingredient_aliases_core.sql   ← DB 시드 (8 영양소 × ~110 aliases)

계약
  docs/product/pipeline-contract.md ← 절대 규칙 + 각 스테이지 I/O
  docs/product/engine-rules.md      ← 분석 엔진 규칙
  docs/product/api-contracts.md     ← API 계약

이력
  docs/product/portfolio-log.md    ← 의사결정 이력 (최신 항목 먼저)
```
