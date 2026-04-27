# Session brief — NUTRISENSE
<!-- 
  이 파일은 모든 세션(Claude Code, Codex, 오케스트레이터)이 가장 먼저 읽어야 하는 파일입니다.
  어느 에이전트든 이 파일 하나로 지금 상태를 파악할 수 있어야 합니다.
  Update: 매 작업 완료 후 project-state.json과 함께 업데이트 (CLAUDE.md working agreement #10)
-->

## 실제 진행 상태 (2026-04-27 기준)

| 패키지 | 상태 |
|--------|------|
| 백엔드 API (`backend-api/`) | Phase 2 진행 중 — OCR/분석 엔드포인트 구현됨. AI route 미구현 |
| 모바일 (`nutriSenseApp/`) | Phase 3 진행 중 — 스캔 → 결과요약 → 저장 흐름 구현됨 |
| Supabase | Phase 2 진행 중 — 기본 마이그레이션 완료, 일부 테이블 미구현 |
| QA | 미시작 |

**공식 페이즈**: Phase 2 in_progress  
**참고**: Phase 1 exit gate를 공식으로 통과하지 않았지만 문서 정합성은 완료됨.  
Phase 3 모바일 작업 일부가 Phase 2보다 선행 구현됨 — 의도적 결정.

---

## 마지막으로 완료한 작업 (2026-04-27)

**삭제된 핵심 프로젝트 파일 복구**
- Codex 세션 로그에서 `nutriSenseApp/package.json`, `app.json`, `tsconfig.json`, Supabase pregnancy/allergies migration, backend Supabase integration helper/test 본문을 복구
- 전체 `~/.codex/sessions/**/rollout-*.jsonl`의 `apply_patch Add/Update` 이력을 재파싱해 추가 누락 파일 `backend-api/tests/README.md` 복구
- 본문 출력이 없던 `nutriSenseApp/.gitignore`, `eslint.config.js`는 Expo 기본 패턴으로 복구
- lint 중 추가 누락이 확인된 `components/haptic-tab.tsx`, `components/shared/SectionHeader.tsx`, `components/shared/StatusBadge.tsx` 최소 복구
- `npm install` 완료: `package-lock.json` 및 `node_modules/` 재생성
- 검증: JSON/JS/Python 문법 확인 통과, `npm run lint -- --no-cache`는 에러 0개/경고 28개, Codex Add/Update 이력 기준 현재 누락 0개

---

## 다음으로 해야 할 작업 (우선순위 순)

### 즉시 (Phase 2 blocker)
1. **B003 — AI 어시스턴트 라우트 미구현**  
   `POST /v1/ai/explain` 구현 필요. 모델: Claude API (claude-sonnet-4-6).  
   담당: ai-assistant 에이전트. 스펙: `.claude/agents/ai-assistant.md`

2. **B002 — 미구현 마이그레이션**  
   남은 필요 테이블: `ingredient_aliases`, `ai_explanations`, `recent_state_logs`  
   참고: `profiles.pregnancy_status`, `profiles.allergies` migration 파일은 2026-04-27 복구됨  
   담당: supabase-data 에이전트

### 다음 (Phase 2 진행)
3. **B005 — 분석 규칙 데이터 소스 결정**  
   KDCA vs NIH 기준값 결정 후 `rules/1.0.0.json` provisional_bootstrap 상태 해제  
4. **B006 — ingredient_aliases 초기 시드**  
   ko/en/ja/zh 별칭 50-100개 큐레이션 필요

### 그 다음 (Phase 3)
5. **B008 — 최근 상태 캡처 화면** + profile-setup에 conditions/medications/allergies 추가
   (B007 해결됨 — 2026-04-23)

---

## 절대 건드리지 말 것

| 금지 사항 | 이유 |
|-----------|------|
| 분석 엔진 규칙 수정 | B005 미해결 — `rules/1.0.0.json`은 provisional_bootstrap 상태 |
| supplement_logs 직접 쓰기 (리뷰 게이트 우회) | pipeline-contract.md Rule 6 위반 |
| AI 복사본 변경 | `.claude/skills/safety-copy-review/SKILL.md` 통과 전 불가 |
| Analysis Agent에서 LLM 호출 | pipeline-contract.md Rule 2 위반 |

---

## 열린 블로커 요약

전체 내용: `.claude/state/blockers.json`

| ID | 심각도 | 설명 | 담당 |
|----|--------|------|------|
| B002 | blocking | 미구현 마이그레이션 | supabase-data |
| B003 | blocking | AI 라우트 미구현 | ai-assistant |
| B004 | blocking | 백엔드 배포 타겟 미결정 | portfolio-ops |
| B005 | blocking | 분석 기준값 데이터 소스 미결정 | analysis-engine |
| B006 | blocking | ingredient_aliases 초기 시드 | normalization-agent |
| B008 | blocking | 최근 상태 캡처 화면 미구현 | mobile-ui |
| ~~B007~~ | ~~resolved~~ | ~~두 번 스캔 화면~~ 2026-04-23 해결 | — |

---

## 구현된 API 엔드포인트 (현재 동작 중)

```
POST /v1/ocr/normalize        → OCR + 파싱 + 정규화 (Stage 1-3)
POST /v1/supplements/log      → 스택에 저장
POST /v1/analysis/run         → 전체 스택 결정론적 분석 (저장됨)
GET  /v1/analysis/:id         → 분석 결과 폴링
POST /v1/analysis/preview     → 후보 제품 미리보기 분석 (저장 안 됨)
GET  /health                  → 헬스체크
```

미구현:
```
POST /v1/ai/explain           → AI 어시스턴트 (B003)
```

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
