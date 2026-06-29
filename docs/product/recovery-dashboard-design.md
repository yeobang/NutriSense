# 회복 대시보드 · 점진적 데이터 설계 (Recovery Dashboard & Progressive Data Design)

> 상태: **설계안 (개발 전)**. 2026-06-29 작성. 구현 전 spec-hardening 통과 + 본 문서 합의 필요.
> 관련 캐논: `wearable-recovery-spec.md`, `ux-principles.md`, `domain-model.md`, `evidence-library.md`, `backend-api/app/recovery/engine.py`.

## 1. 배경 — 왜 이 설계가 필요한가

현재 회복 엔진(`engine.py`)은 **올오어낫씽** 구조다:

```python
KEY_SIGNALS = ("resting_hr_bpm", "hrv_sdnn_ms", "sleep_hours")
if any(k in missing for k in KEY_SIGNALS):
    return insufficient_data        # → 홈 "데이터 없음"
```

실제 사용자 디바이스 진단 결과(2026-06-29): RHR 63bpm·HRV 51.8ms는 **정상 수신**되는데 수면 샘플이 0개라, 수면 하나가 빠졌다는 이유로 전체가 `insufficient_data`로 떨어져 홈이 몇 주간 비어 있었다. 이는 "수면이 안 중요해서"가 아니라 **설계 결함**이다.

프리미엄 헬스 데이터 제품은 데이터 결핍을 **오류가 아니라 기회**로 다뤄야 한다. 가진 데이터로 최선을 보여주고, 더 있으면 좋다고 안내하며, 사용자가 무엇을 볼지 통제할 수 있어야 한다.

## 2. 핵심 원칙

1. **Progressive enhancement, never a data wall.** 어떤 신호든 있으면 그것으로 최선의 리딩을 만든다. `insufficient_data`는 *정말 아무 신호도 없거나 베이스라인이 전무할 때*만, 그것도 "여기서 시작해요" 온보딩 톤으로.
2. **데이터 완성도 = 신뢰도.** 신호가 많고 히스토리가 길수록 불확실성이 낮아진다. 적으면 "참고 수준" 톤으로 명시. (제품의 불확실성 언어 원칙과 일치)
3. **사용자가 대시보드를 통제한다.** 메인 화면에 어떤 카드를, 어떤 순서로 볼지 사용자가 선택·고정·재배치한다. 앱이 강요하지 않는다.
4. **익숙한 화면은 안정적이어야 한다.** 새 데이터가 들어왔다고 대시보드가 **자동으로 바뀌지 않는다.** 대신 "추가할까요?" 제안으로 띄우고, 채택은 사용자 몫이다.
5. **"있으면 더 좋아요" 안내.** 빠진 신호마다 가치 제안을 한다 (수면 추적 켜기 등). 강요·오류가 아니라 부드러운 넛지 + 근거(Evidence Library) 제시.
6. **현재 데이터에서 가장 유의미한 것을 우선.** 기본/미설정 상태에서는 가진 신호 중 가장 가치 있는 앵글을 앞에 제안한다 (단 §원칙4에 따라 자동 교체가 아니라 기본값/제안으로).

## 3. 데이터 가용성 & 신뢰도 모델

신호를 역할로 구분한다 (현재 엔진의 단일 KEY_SIGNALS 대체):

| 구분 | 신호 | 역할 |
|---|---|---|
| **코어(core)** | `resting_hr_bpm`, `hrv_sdnn_ms` | **둘 다 + 각각 7일 베이스라인**이면 리딩 생성 (결정 2026-06-29: 회복 해석 신뢰도 위해 코어 2개 모두 요구) |
| **강화(enhancing)** | `sleep_hours`, `training_load_7d`, `respiration_rate`, 운동 | 있으면 정확도·전용 신호·낮은 불확실성. 없으면 리딩을 막지 않고 enrichment 제안 대상 |
| **주관(subjective)** | recent_state(피로/수면질/스트레스/통증) | peer 신호. 객관 신호와 교차검증 |

**리딩 가능 판정 (개정, 결정 2026-06-29):**
- RHR·HRV **둘 다** 7일 베이스라인을 가지면 → **리딩 생성**.
- 둘 중 하나라도 없거나 베이스라인 전무 → `insufficient_data` (온보딩 톤 "데이터를 모으는 중이에요"). 단 이때도 빠진 코어 신호에 대한 enrichment 안내를 함께 제공.
- (트레이드오프: 코어 2개 모두 요구는 초기 리딩이 다소 늦게 뜨지만 회복 해석 신뢰도를 보장. 운용 중 너무 빡빡하면 재검토.)

**신뢰도(uncertainty_level)** = 사용 가능한 신호 수 × 베이스라인 길이로 산출:
- high uncertainty: 코어 2개 + 강화 신호 없음 (최소 조건 충족)
- medium: 코어 2개 + 강화 1개
- low: 코어 2개 + 강화 다수 + 충분한 히스토리

**신뢰도 노출 방식 (결정 2026-06-29):** 정성 라벨("참고 수준 / 보통 / 높음")을 메인으로 하고, UI가 번잡하지 않으면 작은 수치(%)를 보조로 병기. 번잡하면 수치 생략하고 라벨만.

## 4. 엔진 설계 변경 (`backend-api/app/recovery/engine.py`)

1. **KEY_SIGNALS 게이트 제거 → 코어 기반 best-effort.** `any(missing)` 단락 로직을 코어-가용성 판정으로 교체.
2. **신뢰도 스케일링.** `uncertainty_level`을 데이터 완성도 함수로 계산.
3. **출력에 `enrichment_suggestions` 추가** (신규 필드). 빠진 강화 신호별로 `{signal, value_proposition, evidence_topic?}` 리스트. 예: `{"signal":"sleep_hours","value_proposition":"수면 추적을 켜면 회복 정확도가 올라가요"}`.
4. **출력에 `available_signals` / `data_completeness` 추가.** UI가 "무엇을 보여줄지" 판단할 근거.
5. **결정성 유지.** 동일 입력 → 동일 출력. 무작위·시각분기·LLM 없음. (기존 계약 준수)
6. **단위 버그 수정.** 심박/호흡의 `× 60` 변환 제거 — 디바이스 진단에서 raw 값이 이미 분당 단위(RHR 63, HR raw 61)임이 확인됨. `queryHRPercentiles`, `queryRespirationRate`(`lib/healthkit.ts`) 점검.

## 5. 대시보드 UX 설계 (`app/(tabs)/index.tsx` 등)

### 5.1 사용자 통제 (customization)
- 사용자가 메인 화면 카드를 **선택 / 순서 변경 / 고정·숨김** 할 수 있다.
- 카드 후보: RecoveryHero, 각 SignalCard(수면/HRV/RHR/호흡/훈련부하), DailyReadSummary, EvidenceCard, StackInsightCard, RecentStatePrompt 등 (현재 컴포넌트 재사용).
- "대시보드 편집" 모드 (드래그 재정렬 + 토글).

### 5.2 안정성 (stability — 가장 중요)
- 새 신호 데이터가 들어와도 **기존 레이아웃을 자동 변경하지 않는다.**
- 대신 비침투적 배너/제안: *"HRV 데이터가 새로 들어왔어요 — 대시보드에 추가할까요? [추가] [나중에]"*.
- 사용자가 한 번 구성한 레이아웃은 영구 저장되고, 데이터 가용성 변화와 무관하게 유지된다.

### 5.3 기본값 (smart defaults)
- 신규 사용자: 가용 신호 기준 합리적 기본 레이아웃 (코어 신호 우선).
- 미설정 상태에서만 §3 우선순위로 기본 배치. 사용자가 손대는 순간 그 선택이 우선.

### 5.4 enrichment 넛지
- 빠진 강화 신호는 대시보드 하단 또는 전용 "더 정확하게 만들기" 섹션에 dismissible 카드로.
- 강요·반복 알림 금지. dismiss하면 일정 기간 재노출 안 함.

## 6. 데이터 모델

신규: 사용자별 대시보드 환경설정 저장. **결정(2026-06-29): 전용 테이블 채택.**
- `dashboard_preferences` (user_id PK/FK, `layout` JSONB = 카드 순서/표시여부, `dismissed_suggestions` JSONB, updated_at). RLS: 본인만 read/write. `supabase-schema-guard` 스킬로 마이그레이션 + 클라이언트 타입 동기화.

## 7. 단계별 구현 계획

- **Phase 1 — 엔진 unblock (✅ 구현됨 2026-06-29, recovery-1.2.0):** CORE=RHR+HRV 게이트, 수면 등 enhancing은 missing_data_warnings로 노출 + 수면 없으면 uncertainty 한 단계 상향. 심박/호흡 ×60 단위 버그 수정(kingstinct v14가 이미 분당 단위 반환). 엔진 테스트 갱신(백엔드 430 passed). → 사용자 폰 홈에 RHR/HRV 리딩 노출.
- **Phase 2 — enrichment 넛지 (✅ 구현됨 2026-06-29):** missing_data_warnings → "있으면 더 좋아요" 매핑(`lib/enrichment-suggestions.ts`) + `EnrichmentNudge` 카드를 홈 탭에 연결. enrichment는 별도 DB 컬럼 없이 기존 missing_data_warnings에서 파생(마이그레이션 불필요). 보수적 카피(safety-copy-review 톤). dismiss 영구정책은 Phase 3.
- **Phase 3 — 대시보드 통제 + 안정성:** §5.1~5.3 + §6 데이터 모델. 편집 모드, 영구 저장, "추가 제안" 패턴.
- **Phase 4 — 프리미엄 깊이:** §3 우선순위 + Evidence Library 카드 연결로 "왜 중요한지" 근거 제공.

각 단계: 엔진/계약 변경은 `fastapi-analysis-engine` 스킬, 안전 카피는 `safety-copy-review`, UI는 `expo-ui-polish` 스킬을 따른다.

## 8. 결정 사항 & 남은 항목

**결정됨 (2026-06-29):**
1. 코어 신호 = **RHR + HRV 둘 다** 요구 (회복 해석 신뢰도 우선).
2. 신뢰도 노출 = **정성 라벨 메인 + 작은 수치 보조**(번잡하면 수치 생략).
3. 대시보드 환경설정 저장 = **전용 테이블 `dashboard_preferences`**.

**남은 항목 (구현 중 확정):**
4. enrichment 제안 빈도/dismiss 정책 구체값.
5. 기본 레이아웃의 정확한 카드 순서.
6. 단위 변환: kingstinct v14가 신호별로 반환하는 단위 전수 확인 (HR/호흡 외 추가 점검).

## 9. 영향받는 문서 / 테스트

- 캐논 업데이트: `wearable-recovery-spec.md`(신호 역할·best-effort), `ux-principles.md`(원칙 3·4 추가), `domain-model.md`(dashboard_preferences), `release-criteria.md`("데이터 부분 보유" 상태 게이트).
- 테스트: `tests/test_recovery_service.py` / 엔진 유닛 — insufficient 조건 변경, enrichment 출력, 신뢰도 스케일 케이스 추가.
