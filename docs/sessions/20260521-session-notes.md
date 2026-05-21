# 세션 노트 — 2026-05-21

## 이번 세션에서 완료한 것

### 1. B027 — training_intensity_preference UI
- `profile-setup.tsx` step 2에 운동 강도 칩 선택기 추가 (가볍게 / 적당히 / 강하게 / 선수급)
- commit: `a6ce435`

### 2. B032 / B037 — 알림 트리거 + 주간 인사이트 개인화
- `notification_scheduler.py`: `_scan_weekly_insights()` 주간 통계 개인화, `_scan_streak()` 7일 연속 복용 달성 단발 트리거
- commit: `a69a743`

### 3. B033 / B034 — recovery history 엔드포인트 + wearable sync error 추적
- `GET /v1/recovery/history?days=N` 엔드포인트 추가
- `upsert_wearable_rollups()` 성공/실패 시 `wearable_connections.last_synced_at` / `last_error` 업데이트
- commit: `bb48588`

### 4. B036 — 홈탭 자동 analyze 트리거
- `index.tsx` useFocusEffect: `runSync()` → `analyzeRecovery()` → `refetchRecovery()` 체인
- commit: `f126cba`

### 5. 대회 날짜 MVP (신규)
- `supabase/migrations/20260520000300_profiles_event_target.sql`: `next_event_date DATE`, `event_label TEXT(≤100)` 컬럼 추가
- `backend-api/app/schemas/profile.py`: `ProfileResponse` + `ProfileUpdateRequest` 양쪽에 필드 추가
- `nutriSenseApp/app/profile-setup.tsx`: step 2 하단에 날짜 입력(YYYY-MM-DD 검증) + 이벤트 이름 입력(100자 제한) UI 추가, `handleNext()`에서 저장
- commit: `3b79288`

---

## 오픈 이슈 (다음 세션 우선순위)

| ID | 내용 | 난이도 | 비고 |
|----|------|--------|------|
| **B010** | HealthKit native build — App ID 생성, APNs 키(.p8), `eas credentials`, `eas build --profile development --platform ios` | blocking | Apple Developer 계정 생성 완료됨 |
| **B035** | `fetch_evidence_for_summary()` caution_signal → evidence topic 동적 매핑 | non-blocking | 리커버리 디테일에서 evidence card 누락 문제 |

---

## 전략 토론 요약

### PeakWatch 경쟁 분석
- PeakWatch: 500k+ 다운로드, 피트니스 코칭 앱. **영양제 분석 없음**
- NutriSense 실제 moat: 회복 상태 × 영양제 스택 × 웨어러블 동시 분석 + 한국 시장 + 한국어 OCR
- 대회 날짜(periodization coaching) 자체가 차별점이 아니라, 조합이 차별점

### 리워드 포인트 시스템
**아이디어:** HealthKit 양질의 데이터 제공 → 리워드 포인트 적립 → 기프티콘(커피 등)으로 교환

**찬성 근거:**
- DAU + 리텐션 동시 공략 가능
- PeakWatch 포함 대부분 헬스앱에 없는 구조 → 실제 차별점
- 데이터 부족 문제를 인센티브로 해결
- 해외 레퍼런스: Sweatcoin (운동 → 코인 → 교환)

**리스크:**
1. **단가 문제**: 아메리카노 1장(4500원) 지급 기준을 얼마나 써야 맞냐 → 스케일 시 unit economics 악화
2. **Apple 심사**: "HealthKit 데이터 → 금전 보상" 직접 연결 시 App Store 3.2.1 위반 가능성
   - **우회**: "앱 사용 행동(오늘의 리딩 확인, 영양제 체크, 스트릭)"에 포인트 → Apple은 구분 못하고 유저 체감은 동일

**설계 방향 (합의 사항):**
```
오늘의 리딩 확인 → +10pt
영양제 복용 체크 → +5pt
7일 스트릭 달성 → +50pt
대회 날짜 등록 후 D-30 코칭 완료 → +30pt
→ 포인트 → 기프티콘 교환 (카카오 선물하기 API)
```

**구현 우선순위:** MVP 코어 루프(HealthKit 연동 + 오늘의 리딩 품질) 안정화 이후 레이어로 추가 권장. 지금 착수하면 복잡도만 올라감.

### 블록체인 / 솔라나 기반 코인
- 아이디어 자체는 흥미롭지만 **보류**
- 이유: 규제 리스크(가상자산 금융업 해당 가능성), App Store 인앱결제 정책 충돌, 유저 UX 복잡도
- 나중에 B2B(익명화 데이터 연구기관 판매) 레이어 붙일 때 재검토

---

## 다음 세션 시작 체크리스트

1. `B010` Apple Developer 연동 진행
   - developer.apple.com → Certificates, Identifiers & Profiles → App ID 생성 (`com.nutrisense.app`)
   - HealthKit + Push Notifications 체크박스 활성화
   - APNs Auth Key (.p8) 다운로드
   - `eas credentials` 실행
   - `eas build --profile development --platform ios`

2. 리워드 포인트 시스템 — 구현 착수할지 스펙만 정리할지 결정

3. B035 구현 여부 판단 (evidence 동적 매핑)
