# Session brief — NUTRISENSE
<!-- 
  이 파일은 모든 세션(Claude Code, Codex, 오케스트레이터)이 가장 먼저 읽어야 하는 파일입니다.
  어느 에이전트든 이 파일 하나로 지금 상태를 파악할 수 있어야 합니다.
  Update: 매 작업 완료 후 project-state.json과 함께 업데이트 (CLAUDE.md working agreement #10)
-->

## 실제 진행 상태 (2026-04-28 기준)

| 패키지 | 상태 |
|--------|------|
| 백엔드 API (`backend-api/`) | Phase 2 진행 중 — OCR/분석/AI 라우트 모두 구현 완료 |
| 모바일 (`nutriSenseApp/`) | Phase 3 진행 중 — 스캔→결과요약→저장 흐름 + 프로필 건강 정보 단계 구현 |
| Supabase | Phase 2 진행 중 — 마이그레이션 파일은 모두 작성됨, DB 적용/검증 필요 |
| QA | 미시작 |

**공식 페이즈**: Phase 2 in_progress  
**참고**: Phase 1 exit gate를 공식으로 통과하지 않았지만 문서 정합성은 완료됨.  
Phase 3 모바일 작업 일부가 Phase 2보다 선행 구현됨 — 의도적 결정.

---

## 마지막으로 완료한 작업 (2026-04-28)

**자율 모드 사이클 1 — 상태 파일 동기화**
- B003 → R009로 이동 (POST /v1/ai/explain은 commit 04d67ce에서 출시 완료)
- B002 description 좁힘: 마이그레이션 파일 작성됨 → "원격/로컬 DB 적용 및 검증"만 남음
- B008 description 좁힘: profile-setup의 건강 정보 단계는 04-27에 추가됨 → "최근 상태 캡처 화면만 미구현"
- session-brief / current-phase / project-state 갱신
- portfolio-log 항목 추가

**바로 직전 (2026-04-27, commit 04d67ce)**
- POST /v1/ai/explain 구현 (Claude API + prompt caching)
- profile 테이블에 pregnancy_status / conditions / medications / allergies 추가
- profile-setup UI에 Step 4 건강 정보 (ko/en 번역)
- 신규 마이그레이션 3개: ingredient_aliases / ai_explanations / recent_state_logs

---

## 다음으로 해야 할 작업 (우선순위 순)

### 사이클 2 — 분석 엔진 코어 (자율 모드 진행 중)
1. **rules/1.0.0.json 작성** — 8개 핵심 영양소 (Vit D, C, Magnesium, Omega-3, Zinc, Calcium, B12, Iron) × per-life-stage RDA/UL. 출처는 KDCA bootstrap, status="provisional_bootstrap" 명시 (B005 정식 결정 전까지)
2. **engine 시그니처 확장**: classify_entries(..., profile_context) — life_stage / pregnancy_status에 맞는 임계값 선택
3. **테스트**: 같은 비타민D 4000IU 입력이 adult vs pregnant에서 다른 분류 나오는지 검증

### 사이클 3 — 다국어 정규화 (자율 모드 진행 중)
4. **B006 — ingredient_aliases 시드** — 8개 영양소 × 4언어 (ko/en/ja/zh) 큐레이션
5. **normalization.py 리팩터** — DB의 ingredient_aliases 테이블 우선 조회, fixture는 fallback
6. **4-language 골든 테스트** — 한·일·중·영 라벨 픽스처가 모두 동일 canonical_id로 매핑

### 사이클 4 — End-to-end 통합
7. **POST /v1/supplements/log 활성화** (RPC는 이미 있음, 라우트만 wire)
8. **E2E 통합 테스트**: 4-language scan → normalize → save → analyze with profile context

### 그 다음 (사람 결정 필요 — 자율 모드 스킵)
9. **B004** — 백엔드 배포 타겟 (Vercel / Fly / Render 등 선택)
10. **B005** — KDCA vs NIH 정식 결정 (rules JSON의 provisional_bootstrap 해제)
11. **B008 잔여** — recent-state 캡처 화면 (mobile-ui)

---

## 절대 건드리지 말 것

| 금지 사항 | 이유 |
|-----------|------|
| rules/1.0.0.json의 provisional_bootstrap 상태 해제 | B005 미해결 — 정식 KDCA/NIH 선택 전까지 bootstrap 유지 |
| supplement_logs 직접 쓰기 (리뷰 게이트 우회) | pipeline-contract.md Rule 6 위반 |
| AI 사용자 노출 카피 변경 | `.claude/skills/safety-copy-review/SKILL.md` 통과 전 불가 |
| Analysis Agent에서 LLM 호출 | pipeline-contract.md Rule 2 위반 |
| 원격 Supabase에 migration 직접 적용 | 자율 모드 가드레일 (사람 검토 필요) |

---

## 열린 블로커 요약

전체 내용: `.claude/state/blockers.json`

| ID | 심각도 | 설명 | 담당 |
|----|--------|------|------|
| B002 | blocking | 마이그레이션 파일 작성됨, DB 적용 + 검증만 남음 | supabase-data |
| B004 | blocking | 백엔드 배포 타겟 미결정 | portfolio-ops |
| B005 | blocking | 분석 기준값 데이터 소스 (KDCA vs NIH) 미결정 | analysis-engine |
| B006 | blocking | ingredient_aliases 초기 시드 (자율 모드 사이클 3에서 부분 진행) | normalization-agent |
| B008 | blocking | 최근 상태 캡처 화면 미구현 (프로필 건강 정보 단계는 완료) | mobile-ui |
| ~~B003~~ | ~~resolved~~ | ~~AI 라우트~~ R009 — 2026-04-27 해결 | — |
| ~~B007~~ | ~~resolved~~ | ~~두 번 스캔 화면~~ 2026-04-23 해결 | — |

---

## 구현된 API 엔드포인트 (현재 동작 중)

```
POST /v1/ocr/normalize        → OCR + 파싱 + 정규화 (Stage 1-3)
POST /v1/supplements/log      → 스택에 저장 (현재 NotImplementedError, 사이클 4에서 활성화 예정)
POST /v1/analysis/run         → 전체 스택 결정론적 분석 (저장됨)
GET  /v1/analysis/:id         → 분석 결과 폴링
POST /v1/analysis/preview     → 후보 제품 미리보기 분석 (저장 안 됨)
POST /v1/ai/explain           → AI 어시스턴트 (claude-sonnet-4-6)
GET  /health                  → 헬스체크
```

⚠️ **분석 엔진 주의**: `backend-api/app/analysis/rules/1.0.0.json` 파일이 아직 없어 엔진 실행 시 FileNotFoundError. 사이클 2에서 작성 예정.

---

## 핵심 파일 위치

```
하네스
  .claude/state/session-brief.md   ← 지금 이 파일 (가장 먼저 읽기)
  .claude/state/current-phase.json ← 공식 페이즈 상태
  .claude/state/blockers.json      ← 열린 블로커 목록
  .claude/state/project-state.json ← 도메인별 진행 상태

계약
  docs/product/pipeline-contract.md ← 절대 규칙 + 각 스테이지 I/O
  docs/product/engine-rules.md      ← 분석 엔진 규칙
  docs/product/api-contracts.md     ← API 계약

에이전트
  .claude/agents/<role>.md         ← 각 에이전트 역할 정의
  AGENTS.md                        ← 라우팅 테이블

이력
  docs/product/portfolio-log.md    ← 의사결정 이력 (최신 항목 먼저)
```
