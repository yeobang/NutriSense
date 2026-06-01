# Cardio Efficiency Model — NUTRISENSE

> 이 문서는 NutriSense의 핵심 분석 엔진인 **심박 효율 모델**의 단일 권위 스펙이다.
> 모든 구현은 이 문서의 수식, 스키마, 규칙을 따라야 한다.
> 하네스 엔지니어링(Claude / Codex / Gemini) 공통 참조점.

---

## 1. 핵심 개념 — 아버지의 통찰을 수식으로

### 관찰 명제

> "동일한 거리와 속도로 달릴 때, 시간이 지날수록 더 낮은 심박 범위에서 같은 퍼포먼스가 나온다.
> 이 변화의 속도가 가속도이고, 이 가속도의 변화 주기를 찾으면 훈련 방식과 외부 요인의 유효성을 검증할 수 있다."

### 왜 HR이 낮아지는가 (메커니즘)

Zone 2 훈련에서 HR이 같은 페이스에 대해 낮아지는 이유는 세 단계로 진행된다:

| 단계 | 메커니즘 | 발현 시점 | HR 변화 |
|---|---|---|---|
| 1 | 미토콘드리아 밀도 증가 → 산소 추출 효율화 | 3-5주 | 빠른 초기 개선 |
| 2 | 지방 산화율 증가 → 글리코겐 절약, 대사 스트레스 감소 | 5-8주 | 완만한 개선 |
| 3 | 심박출량(Stroke Volume) 증가 → 심장 1회 박동량 증가 | 8-14주 | 느리지만 구조적 개선 |

적응 속도 곡선의 **모양**으로 어느 단계가 진행 중인지 추정할 수 있다:
- 급격한 초기 개선 → 미토콘드리아 주도
- 완만하지만 꾸준한 개선 → 심장 구조 변화 주도
- 정체 후 자극 변화로 재개선 → 새 과부하에 반응

---

## 2. 핵심 지표 수식

### 2-1. Heart Rate Efficiency Index (HEI, 심박 효율 지수)

```
HEI = GAP / avg_hr

GAP (Grade Adjusted Pace) = 실제 페이스를 고도로 보정한 값
  GAP = pace_sec_per_km × (1 + grade_correction_factor)
  grade_correction_factor = elevation_gain_m / distance_m × 0.033  (Strava 근사식)

단위: sec/km per bpm
낮을수록 좋다 (같은 HR에서 더 빠른 페이스)
```

**비교 가능 세션만 사용** — Section 3 기준 세션 정의 참조.

---

### 2-2. Adaptation Velocity (적응 속도, V)

```
V(t) = [HEI_weekly_avg(t) - HEI_weekly_avg(t - 28d)] / 4

단위: HEI 단위 / 주
양수 → 효율 개선 중
음수 → 효율 저하 중

최소 요구: 각 4주 구간에 reference_session ≥ 2개
```

---

### 2-3. Adaptation Acceleration (적응 가속도, A) — 핵심 차별 지표

```
A(t) = [V(t) - V(t - 28d)] / 4

단위: HEI 단위 / 주²
해석:
  A > 0        → 개선이 빨라지는 중 (훈련 효과 최대화 구간)
  A ≈ 0        → 안정적 선형 개선 중
  A < 0, V > 0 → 개선 둔화 (정체 접근 중) ← 훈련 자극 변화 고려
  A < 0, V ≈ 0 → 정체기 완전 진입 → 자극 변화 필요
  A < 0, V < 0 → 효율 역행 (회복 부족 / 외부 요인 개입 의심)

최소 요구: 8주 이상의 reference_session 데이터
```

---

### 2-4. Aerobic Decoupling (에어로빅 디커플링) — Zone 2 순도 검사

```
Decoupling = [(Pace:HR_후반) - (Pace:HR_전반)] / (Pace:HR_전반) × 100 (%)

전반 = 세션 첫 50% 시간
후반 = 세션 후 50% 시간
Pace:HR = avg_pace / avg_hr (해당 구간)

해석:
  < 5%   → Zone 2 순도 높음, 에어로빅 베이스 충분
  5-8%   → 경계. Zone 2 강도가 약간 높거나 에어로빅 베이스 부족
  > 8%   → 실제로는 Zone 3 또는 그 이상. Zone 2 효과 반감

트렌드:
  동일 강도에서 Decoupling이 점점 낮아짐 → 에어로빅 깊이 성장 확인
```

---

### 2-5. Heart Rate Recovery (HRR, 심박 회복 속도)

```
HRR_60s = HR_at_workout_end - HR_at_60s_post_workout  (bpm)
HRR_120s = HR_at_workout_end - HR_at_120s_post_workout (bpm)

해석 (일반 성인 기준):
  HRR_60s > 25bpm → 양호
  HRR_60s 12-25bpm → 평균
  HRR_60s < 12bpm → 회복 기능 저하 가능성

트렌드: 훈련 주기 전반에 걸쳐 HRR이 증가하면 → 자율신경계 피트니스 개선 확인
주의: 운동 직후 충분한 쿨다운 없으면 측정 불가 (Apple Watch는 운동 종료 후 자동 기록)
```

---

### 2-6. HR Drift (심박 드리프트)

```
HR_drift_pct = (HR_second_half_avg - HR_first_half_avg) / HR_first_half_avg × 100 (%)

정상 허용 범위: < 5% (일정 강도 유지 세션)
> 5% → 심폐 피로, 탈수, 더위, 영양 부족 중 하나 이상
> 8% → 강도가 Zone 2를 초과했거나 컨디션 악화

트렌드: 동일 강도 장거리에서 drift가 감소 → 에어로빅 지구력 성장
```

---

### 2-7. LT1 HR 추정 (Zone 2 천장 이동 추적)

```
LT1 추정 = HR 분포에서 페이스-HR 관계가 선형을 벗어나는 변곡점

구현:
  1. 여러 세션의 (pace, HR) 쌍을 수집
  2. HR 구간별 pace 변화율 계산
  3. pace 변화율이 급격히 감소하는 HR = LT1 추정치

정밀도: ±3-5bpm (lab 없는 환경)
트렌드: LT1이 점점 높아짐 = Zone 2 천장이 올라감 = 에어로빅 능력 근본 성장

최소 요구: 세션 20개 이상 (다양한 강도 포함)
```

---

## 3. 기준 세션 정의 (Reference Session)

**비교 가능한 세션**만 HEI 계산에 포함된다. 기준을 충족하지 못한 세션은 `is_reference_session = false`로 저장되고 효율 추세 계산에서 제외된다.

### 포함 기준

| 조건 | 기준값 | 이유 |
|---|---|---|
| 운동 종류 | 달리기 (또는 사이클, 종목별 분리) | 종목 간 HR 반응이 다름 |
| 거리 | 사용자 기준 세션 거리 ±20% | 너무 짧으면 드리프트 미발생 |
| 최소 시간 | 20분 이상 | Zone 2 steady-state 도달 시간 |
| 평균 HR 구간 | Zone 2 범위 (개인 설정 또는 MAF HR ± 10bpm) | Zone 2 외 세션은 다른 에너지 시스템 |
| HR 안정화 | 초반 5분 제외 후 계산 | warm-up 시간 배제 |

### 제외 기준

| 조건 | 이유 |
|---|---|
| 세션 당일 음주 기록 있음 | 음주는 HR을 구조적으로 상승시킴 |
| 전날 수면 < 개인 평균 - 1.5h | 수면 부족은 HR baseline을 왜곡 |
| 세션 전 24h 이내 고강도 훈련 | 누적 피로가 HR에 영향 |
| 기온 데이터 있을 때 > 28°C | 더위는 심박을 구조적으로 올림 |
| HR 데이터 공백 > 30초 | 센서 이탈로 신뢰도 저하 |
| Decoupling > 12% | Zone 2 강도를 벗어난 세션 |

### 기준 세션 그룹

동일 `reference_group_id`로 묶이는 조건:
- 같은 운동 종류
- 거리 ±20% 범위
- 동일 사용자 Zone 2 HR 범위

---

## 4. 적응 사이클 탐지 (Adaptation Cycle Detection)

아버지가 말한 "변화 주기를 찾아내면"을 자동화하는 알고리즘.

### 사이클 단계 분류

```
매주 V(t)와 A(t)를 계산해 사이클 단계를 분류:

IMPROVING:   V > threshold_positive  (효율 개선 중)
ACCELERATING: V > 0 AND A > 0        (개선이 빨라지는 중)
DECELERATING: V > 0 AND A < 0        (개선 둔화, 정체 접근)
PLATEAU:     |V| ≤ threshold_flat    (정체기)
REGRESSING:  V < threshold_negative  (효율 역행)

threshold_positive = +0.003 HEI 단위/주
threshold_flat = ±0.001 HEI 단위/주
threshold_negative = -0.003 HEI 단위/주
```

### 개인 사이클 길이 학습

```
사이클 = IMPROVING 시작 → PLATEAU 진입까지의 주 수

3사이클 이상 관찰 후:
  personal_cycle_length = median(observed_cycle_lengths)

예측:
  "현재 IMPROVING 4주차 → 개인 평균 사이클 6주 → 약 2주 후 정체 가능"
```

### 출력 코드

| Code | 조건 | 사용자 언어 |
|---|---|---|
| `ADAPTATION_ACCELERATING` | A > 0, V > 0 | "적응이 가속 중. 지금이 훈련 효과가 가장 높은 구간." |
| `ADAPTATION_DECELERATING` | A < 0, V > 0 | "개선 속도가 둔화되고 있음. 정체 접근 가능성." |
| `ADAPTATION_PLATEAU` | V ≈ 0 | "현재 정체기. 훈련 자극 변화 또는 회복 점검 필요." |
| `ADAPTATION_REGRESSING` | V < 0 | "효율이 낮아지는 중. 외부 요인 또는 과훈련 점검 필요." |
| `CYCLE_CHANGE_DUE` | 현재 사이클 > personal_cycle_length | "개인 적응 주기 도달. 훈련 자극 변화 적기." |

---

## 5. 자연 실험 설계 (Natural Experiment — 외부 요인 유효성 검증)

아버지 개념의 핵심 응용: "외부 요인의 유효성을 찾아낼 수 있다"

### 원칙

- 인과관계를 주장하지 않는다
- 상관 패턴을 제시한다
- 반복 관찰 시 개인 증거 강도가 높아진다

### 실험 설계

```
개입점 (Intervention) = 보충제 시작/중단, 음주 패턴 변화, 수면 루틴 변화 등

Before window: 개입점 이전 3-4주의 V_before 계산
After window:  개입점 이후 3-4주의 V_after 계산

ΔV = V_after - V_before

해석:
  ΔV > +0.005 → 적응 속도 유의미하게 빨라짐 (이 변수와 함께)
  ΔV < -0.005 → 적응 속도 유의미하게 느려짐
  |ΔV| ≤ 0.005 → 연관성 불명확

신뢰도 조건:
  - 각 window에 reference_session ≥ 3개
  - 같은 시기에 다른 주요 변수 변화 없을 때만 유효
```

### 언어 규칙 (절대 위반 금지)

```
허용:
  "마그네슘 섭취 시작 후 3주, 동일 조건 달리기에서
   심박 효율이 주당 +X% 더 빠르게 개선됐습니다.
   이는 상관 패턴이며 인과관계를 의미하지 않습니다."

금지:
  "마그네슘이 심박 효율을 개선했습니다."
  "마그네슘을 계속 드세요."
  "마그네슘이 원인입니다."
```

### 자동 개입점 탐지

```
lifestyle_events 테이블에서 다음 이벤트를 자동으로 개입점으로 등록:
  - supplement_logs: is_active 상태 변경일
  - recent_state_logs: stress_level 연속 7일 변화
  - wearable_daily_metrics: sleep_hours 연속 7일 평균 변화 > 1h
  - 사용자 수동 입력: "오늘부터 금주", "마그네슘 시작" 등
```

---

## 6. MAF 프로토콜 통합

Phil Maffetone의 Maximum Aerobic Function 테스트는 이 모델의 가장 신뢰도 높은 기준 세션 타입이다.

```
MAF HR = 180 - 나이
  (규칙적 훈련 2년 이상: +5)
  (부상/질병 중: -10)
  (초보자: -5)

MAF 테스트 세션:
  - 거리: 5km 또는 30분
  - 목표 HR: MAF HR ± 5bpm
  - 코스: 가능하면 같은 코스 반복
  - 주기: 4주마다 1회

MAF 테스트 결과 = 해당 HR에서의 평균 페이스
  → 이 숫자가 낮아질수록 에어로빅 베이스 성장 확인
  → 이 추세가 Adaptation Velocity의 가장 신뢰도 높은 단일 지표
```

---

## 7. 훈련 주기 인식 (Periodization Awareness)

**30년 마라토너가 가장 먼저 묻는 것**: "지금 내가 베이스 기간인데 왜 앱이 '효율 역행' 경고를 하냐?"

A(t)와 V(t)의 해석은 훈련 단계에 따라 완전히 달라진다. 단계를 모르면 오진이 발생한다.

### 훈련 단계 정의

```
BASE (베이스)
  특징: 낮은 강도, 높은 볼륨, Zone 1-2 위주
  기대 신호: V > 0 (HEI 빠르게 개선), Decoupling 감소
  A < 0 정상: 개선 속도 둔화는 베이스 안정화 의미
  경보 기준: V < 0 지속 2주 이상

BUILD (빌드)
  특징: 강도 증가, Zone 3-4 비율 증가
  기대 신호: Zone 2 HEI 개선 둔화 (정상), HRR 개선
  A < 0 정상: 고강도 훈련으로 Zone 2 비율 감소 때문
  경보 기준: RHR 지속 상승 + HRV 지속 하락 + V < 0 동시 발생

PEAK (피크)
  특징: 최고 강도, 높은 피로 누적
  기대 신호: HEI 정체 또는 소폭 하락 (피로 누적 정상)
  A < 0, V ≈ 0 정상
  경보 기준: OVERREACHING 신호 (Section 10 참조)

TAPER (테이퍼)
  특징: 대회 전 볼륨 40-60% 감소, 강도 유지
  기대 신호: HEI 일시 하락 가능 (훈련량 감소로 적응 신호 약해짐)
  A < 0, V < 0 → 절대 경보 내지 않음. 정상 반응
  경보 억제: is_taper_phase = TRUE 기간 동안 ADAPTATION_REGRESSING 코드 발생 안 함

RECOVERY (회복)
  특징: 대회/시즌 후 저강도 2-4주
  기대 신호: 모든 지표 일시 하락 (정상)
  분석 중단: 이 기간 데이터는 baseline 계산에서 제외 옵션
```

### 단계 감지 방법

```
자동 감지 (훈련 부하 패턴 기반):
  7일 평균 training_load가...
    이전 28일 평균 대비 < 60%   → TAPER 가능성
    이전 28일 평균 대비 > 130%  → BUILD/PEAK 가능성
    이전 28일 평균 ± 15%         → BASE 또는 RECOVERY

  + Zone 분포:
    zone_4_pct + zone_5_pct > 20% 주 2회 이상 → BUILD/PEAK

사용자 수동 설정 (우선):
  Training Plan 화면에서 현재 단계 직접 선택
  대회 날짜 입력 (next_event_date) → 역산해 단계 추정
```

### 단계별 A(t) 해석 규칙

| 단계 | A < 0, V > 0 | A < 0, V ≈ 0 | A < 0, V < 0 |
|---|---|---|---|
| BASE | 정상 안정화 | 자극 변화 고려 | 경보 |
| BUILD | 정상 (강도↑) | 정상 | 회복 점검 |
| PEAK | 정상 | 정상 | 회복 우선 |
| TAPER | 정상 | 정상 | **경보 없음** |
| RECOVERY | 정상 | 정상 | **경보 없음** |

---

## 8. 환경 보정 (Environmental Normalization)

보정 없이는 여름 데이터와 겨울 데이터를 비교할 수 없다.
기온 1°C 상승 = 같은 페이스에서 HR +약 1bpm.
보정 없으면 8월 HEI와 12월 HEI 비교는 무의미.

### 기온 보정 (Temperature Correction)

```
기준 기온: 15°C (운동 심박 연구 표준 참조 온도)

temp_correction_factor = 1 + max(0, temperature_c - 15) × 0.01
  (15°C 이하: 보정 없음)
  (15°C 초과: 1°C당 1% 페이스 저하 보정)

예:
  25°C → factor = 1.10  (기온 10°C 초과 → 10% 보정)
  30°C → factor = 1.15
  10°C → factor = 1.00  (보정 없음)

normalized_hei = raw_hei × temp_correction_factor
  → 계절 비교에는 normalized_hei 사용
  → 단기 개인 비교에는 raw_hei 사용 (같은 계절이면 보정 불필요)
```

### 습도 보정 (선택적 정밀 보정)

```
heat_index 근사식 (Steadman 1979):
  HI = -8.78469 + 1.61139411T + 2.338549H
       - 0.14611605TH - 0.012308094T²
       - 0.016424828H² + 0.002211732T²H + ...

  T = 기온(°C), H = 상대습도(%)

실용 근사:
  습도 > 60% + 기온 > 20°C → temp_correction에 +0.5°C 가산
  (정밀 기상 데이터 없을 때 사용)
```

### 고도 보정

```
해발 1,000m 이상 운동 시:
  altitude_factor = 1 + (altitude_m - 1000) / 1000 × 0.03
  (1,000m당 HR +약 3% 상승 추정)

normalized_hei = raw_hei × temp_correction_factor × altitude_factor
```

### 데이터 소스 우선순위

```
temperature_c 수집 우선순위:
  1. Garmin/Apple Watch 내장 온도 센서 (있는 경우)
  2. 운동 시작 시간 + GPS 위치 → 기상청 API (선택적)
  3. 사용자 수동 입력
  4. null → 보정 없이 raw_hei 사용, confidence -1 단계
```

---

## 9. 80/20 훈련 분포 (Polarized Training Distribution)

엘리트 마라토너의 훈련 공식: **80% 쉬운 유산소 + 20% 고강도**.
Zone 3는 "회색지대" — 너무 힘들어서 회복이 안 되고, 너무 쉬워서 고강도 자극도 안 된다.

### 분포 계산

```
주간 Zone 분포 (시간 기준):
  easy_pct   = zone_1 + zone_2 시간 합계 / 총 운동 시간
  gray_pct   = zone_3 시간 / 총 운동 시간
  hard_pct   = zone_4 + zone_5 시간 합계 / 총 운동 시간

Polarization Index (PI):
  PI = hard_pct / (gray_pct + hard_pct)

  PI > 0.6 → 폴라라이즈드 훈련 (엘리트 패턴)
  PI < 0.3 → 회색지대 과다 (피로는 쌓이는데 적응 효율 낮음)
```

### 분포 평가 기준

| 상태 | easy% | gray% | hard% | 해석 |
|---|---|---|---|---|
| 이상적 (폴라라이즈드) | > 75% | < 10% | 10-20% | 엘리트 패턴 |
| 허용 (피라미드) | 65-75% | 15-20% | 10-15% | 일반 훈련인 패턴 |
| 회색지대 과다 | < 65% | > 20% | < 10% | 가장 흔한 비효율 패턴 |
| 고강도 과다 | < 60% | any | > 25% | 과훈련 위험 |

### Zone 경계 정의

```
개인 Zone 경계 계산 (Heart Rate Reserve, Karvonen 공식):
  HRR = Max HR - Resting HR

  Zone 1: RHR + HRR × 0.50 이하         (회복, 매우 쉬움)
  Zone 2: RHR + HRR × 0.51 ~ 0.70       (유산소, LT1 이하)
  Zone 3: RHR + HRR × 0.71 ~ 0.80       (회색지대, LT1~LT2 사이)
  Zone 4: RHR + HRR × 0.81 ~ 0.90       (역치, LT2 근처)
  Zone 5: RHR + HRR × 0.91 이상         (최대 강도)

Max HR 추정 (측정값 없을 때):
  = 208 - (0.7 × 나이)  (Tanaka 공식, 220-나이보다 정확)

우선순위:
  1. Garmin/Apple Watch가 제공하는 Zone 경계 사용 (있으면)
  2. 사용자 직접 입력
  3. Karvonen 공식 자동 계산
```

### 회색지대 경보

```
GRAY_ZONE_EXCESS: gray_pct > 20% 2주 연속
  → "이번 주 훈련의 X%가 Zone 3(회색지대)에 집중됐습니다.
     쉬운 날은 더 쉽게, 힘든 날은 더 힘들게 구분하면
     같은 훈련량으로 더 높은 적응 효율을 얻을 수 있습니다.
     참고용입니다."

POLARIZED_EXCELLENT: PI > 0.6, easy_pct > 75%, 4주 이상
  → 긍정 피드백 제공
```

---

## 10. 과훈련 단계 분류 (Overreaching / Overtraining Classification)

30년 마라토너가 앱에서 가장 기대하는 것 중 하나: **"나 지금 그냥 피곤한 건지, 진짜 위험한 건지"**

### 3단계 분류

#### 기능적 과도달 (Functional Overreaching, FOR)
```
특징:
  - 수일~2주 고강도 훈련 후 일시적 퍼포먼스 저하
  - 충분한 회복(3-7일) 후 초과보상 발생
  - 정상적인 훈련 과정의 일부

신호:
  TRAINING_LOAD_SPIKE (7일 부하 > 60% 증가)
  + HRV 단기 하락 (3-5일)
  + RHR 단기 상승 (3-5일)
  + V 일시 하락

지속 기간: < 2주
대응: 3-7일 감량 훈련 → 초과보상 기대
```

#### 비기능적 과도달 (Non-functional Overreaching, NFOR)
```
특징:
  - FOR와 신호는 유사하나 회복에 수주 소요
  - 초과보상 없음, 퍼포먼스 정체

신호 (2주 이상 지속):
  RHR_ELEVATED 지속
  HRV_DECREASED 지속
  V < 0 (HEI 역행)
  주관적 피로 증가 (recent_state.fatigue 연속 입력)
  수면 중단/불면 보고
  + 훈련량 감량해도 회복 안 됨

판별 조건: FOR 신호가 10일 이상 지속 + 3일 감량 후 회복 없음
코드: NFOR_RISK
대응: 2-4주 회복 훈련, 전문가 상담 권고
```

#### 과훈련 증후군 (Overtraining Syndrome, OTS)
```
특징:
  - 수개월 회복 필요
  - 면역 저하, 기분 장애, 호르몬 이상 동반

신호 (앱에서 감지 가능한 범위):
  NFOR_RISK 신호 + 3주 이상 지속
  + HRR 지속 감소 (자율신경계 기능 저하)
  + 운동 중 HR이 예상보다 높지 않고 낮음 (역설적 HR 하락)
  + 사용자 "운동 의욕 없음" 연속 입력

코드: OTS_WARNING
대응: 즉시 의료 전문가 상담 권고 문구 출력 (처방 금지)
```

### 복합 신호 점수 (Composite Overreaching Score)

```
OR_score = 0 (초기값)

+ 2: RHR > baseline_p75 + 10% (3일 연속)
+ 2: HRV < baseline_p25 - 20% (3일 연속)
+ 2: V(t) < -threshold_negative (2주 연속)
+ 1: HRR_60s < 개인 평균 - 5bpm (3회 연속)
+ 1: hr_drift_pct > 10% (2회 연속)
+ 1: Decoupling > 10% (2회 연속)
+ 2: recent_state.fatigue = true (5일 연속)
+ 1: subjective_state_alignment = 'divergent' (3일 연속)

OR_score 해석:
  0-2 → 정상
  3-5 → FOR 가능성 (FUNCTIONAL_OVERREACHING 코드)
  6-8 → NFOR 가능성 (NFOR_RISK 코드)
  9+  → OTS 가능성 (OTS_WARNING 코드)
```

### 경보 언어 규칙

```
FOR 단계:
  "최근 훈련 강도가 높았습니다. 3-5일 가벼운 훈련이
   다음 적응 주기를 위한 준비가 될 수 있습니다. 참고용입니다."

NFOR 단계:
  "2주 이상 회복 신호가 지속되고 있습니다.
   훈련량을 줄이고 전문가와 상태를 확인해보는 것을 고려할 수 있습니다.
   참고용이며, 진단이 아닙니다."

OTS 단계:
  "지속적인 회복 지연 신호가 감지됩니다.
   스포츠 의학 전문가의 확인을 권장합니다.
   이 정보는 참고용이며 의학적 진단이 아닙니다."
```

---

## 11. 데이터 스키마

### workout_sessions 테이블

```sql
CREATE TABLE workout_sessions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID NOT NULL REFERENCES auth.users(id),
  source                  TEXT NOT NULL,         -- 'apple_health' | 'garmin' | 'manual'
  source_workout_id       TEXT,                  -- 원본 HealthKit/Garmin 세션 ID (중복 방지)
  workout_date            DATE NOT NULL,
  workout_type            TEXT NOT NULL,         -- 'running' | 'cycling' | 'swimming' | 'strength' | 'other'
  started_at              TIMESTAMPTZ,
  ended_at                TIMESTAMPTZ,
  duration_seconds        INTEGER,
  distance_m              FLOAT,
  elevation_gain_m        FLOAT,
  avg_pace_sec_per_km     FLOAT,                 -- 달리기 전용
  avg_power_w             FLOAT,                 -- 사이클 전용
  avg_hr_bpm              FLOAT,
  max_hr_bpm              FLOAT,
  hr_first_half_avg       FLOAT,                 -- drift 계산용
  hr_second_half_avg      FLOAT,                 -- drift 계산용
  hr_drift_pct            FLOAT,                 -- (second - first) / first × 100
  hrr_60s_bpm             FLOAT,                 -- 운동 종료 후 60초 HR 강하량
  hrr_120s_bpm            FLOAT,                 -- 운동 종료 후 120초 HR 강하량
  zone_1_pct              FLOAT,
  zone_2_pct              FLOAT,
  zone_3_pct              FLOAT,
  zone_4_pct              FLOAT,
  zone_5_pct              FLOAT,
  temperature_c           FLOAT,                 -- 기온 (°C)
  humidity_pct            FLOAT,                 -- 상대습도 (선택적)
  altitude_m              FLOAT,                 -- 고도 (m, 선택적)
  temp_correction_factor  FLOAT,                 -- Section 8 보정 계수
  grade_adjusted_pace     FLOAT,                 -- GAP (sec/km)
  hei_score               FLOAT,                 -- raw: GAP / avg_hr
  normalized_hei          FLOAT,                 -- 환경 보정 HEI (계절 비교용)
  aerobic_decoupling_pct  FLOAT,                 -- computed
  rpe_score               SMALLINT,              -- 주관적 운동 강도 1-10 (Borg CR10)
  training_phase          TEXT,                  -- 'base'|'build'|'peak'|'taper'|'recovery'|null
  is_reference_session    BOOLEAN DEFAULT FALSE,
  reference_group_id      TEXT,
  exclusion_reason        TEXT,
  is_maf_test             BOOLEAN DEFAULT FALSE,
  raw_hr_samples          JSONB,                 -- 30초 단위 HR 샘플 (선택적)
  created_at              TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX ON workout_sessions (user_id, source, source_workout_id)
  WHERE source_workout_id IS NOT NULL;
CREATE INDEX ON workout_sessions (user_id, workout_date DESC);
CREATE INDEX ON workout_sessions (user_id, reference_group_id, workout_date)
  WHERE is_reference_session = TRUE;
```

### efficiency_snapshots 테이블 (주간 computed)

```sql
CREATE TABLE efficiency_snapshots (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID NOT NULL REFERENCES auth.users(id),
  week_start_date             DATE NOT NULL,
  reference_session_count     INTEGER DEFAULT 0,
  avg_hei                     FLOAT,             -- 해당 주 reference 세션 평균 HEI
  adaptation_velocity         FLOAT,             -- V(t): HEI 변화/주
  adaptation_acceleration     FLOAT,             -- A(t): V 변화/주
  adaptation_phase            TEXT,              -- 'accelerating'|'decelerating'|'plateau'|'regressing'|'insufficient_data'
  training_phase              TEXT,              -- 'base'|'build'|'peak'|'taper'|'recovery'|null
  avg_aerobic_decoupling      FLOAT,
  avg_hrr_60s                 FLOAT,
  avg_hr_drift                FLOAT,
  lt1_hr_estimate             FLOAT,             -- LT1 추정 (세션 20개 이상)
  easy_pct                    FLOAT,             -- Zone 1+2 시간 비율
  gray_pct                    FLOAT,             -- Zone 3 시간 비율
  hard_pct                    FLOAT,             -- Zone 4+5 시간 비율
  polarization_index          FLOAT,             -- hard / (gray + hard)
  overreaching_score          SMALLINT,          -- 복합 OR 점수 (0-12)
  overreaching_stage          TEXT,              -- null|'for'|'nfor_risk'|'ots_warning'
  active_signal_codes         JSONB,             -- 이번 주 발생한 코드 목록
  confidence                  TEXT DEFAULT 'low',
  confidence_reason           TEXT,
  computed_at                 TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, week_start_date)
);
```

### adaptation_cycles 테이블

```sql
CREATE TABLE adaptation_cycles (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID NOT NULL REFERENCES auth.users(id),
  cycle_start_date            DATE NOT NULL,
  plateau_start_date          DATE,              -- V가 0에 수렴한 날짜
  cycle_end_date              DATE,              -- 다음 사이클 시작 또는 현재 진행 중
  cycle_length_weeks          INTEGER,
  peak_velocity               FLOAT,             -- 사이클 내 최대 V
  total_hei_delta             FLOAT,             -- 사이클 내 총 HEI 개선량
  is_active                   BOOLEAN DEFAULT TRUE,
  intervention_events         JSONB,             -- 이 사이클 내 lifestyle_events
  created_at                  TIMESTAMPTZ DEFAULT NOW()
);
```

### lifestyle_events 테이블 (자연 실험 개입점)

```sql
CREATE TABLE lifestyle_events (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                     UUID NOT NULL REFERENCES auth.users(id),
  event_date                  DATE NOT NULL,
  event_type                  TEXT NOT NULL,     -- 'supplement_start' | 'supplement_stop' | 'alcohol_change' | 'sleep_change' | 'training_change' | 'manual'
  event_label                 TEXT,              -- 사용자 가독 레이블
  event_details               JSONB,             -- supplement_id, 이전값, 이후값 등
  auto_detected               BOOLEAN DEFAULT FALSE,
  is_experiment_anchor        BOOLEAN DEFAULT TRUE,  -- 자연 실험 개입점으로 사용
  created_at                  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX ON lifestyle_events (user_id, event_date DESC);
```

---

## 8. 데이터 품질 기준

### 신뢰도 레벨

| 레벨 | 조건 | 제공 가능한 분석 |
|---|---|---|
| `insufficient` | reference_session < 2개 / 4주 | "데이터 쌓는 중" 화면만 |
| `low` | 2-3개 / 4주, 4주 미만 데이터 | Decoupling, HR Drift만 |
| `medium` | 4개 이상 / 4주, 4-7주 데이터 | HEI 추세, Velocity |
| `high` | 4개 이상 / 4주, 8주 이상 데이터 | Velocity + Acceleration + 사이클 탐지 |

### 데이터 부족 시 화면 규칙

- `insufficient`: "기준 달리기 세션이 필요합니다. Zone 2 페이스로 20분 이상 달리기 X회 더 기록하면 효율 분석이 시작됩니다."
- `low`: HEI, Decoupling만 표시. Velocity는 "4주 후 분석 가능"
- 절대 빈 화면이나 에러 화면을 노출하지 않는다

### 이상값 필터링

```
HEI 이상값 제거:
  avg_hr_bpm < 80 또는 > 185 → 제외 (센서 오류)
  avg_pace_sec_per_km < 180 또는 > 600 → 제외 (달리기 기준)
  hr_drift_pct > 25 → 제외 (비정상 세션)
  aerobic_decoupling_pct > 20 → reference_session = false
```

---

## 9. 출력 → AI 설명 인터페이스

### AI가 받는 컨텍스트

```json
{
  "cardio_efficiency": {
    "current_hei": 0.0412,
    "current_normalized_hei": 0.0408,
    "hei_4wk_ago": 0.0389,
    "adaptation_velocity": 0.0006,
    "adaptation_acceleration": -0.0002,
    "adaptation_phase": "decelerating",
    "training_phase": "build",
    "aerobic_decoupling_avg": 4.2,
    "hrr_60s_avg": 23,
    "hr_drift_avg": 3.8,
    "reference_session_count_4wk": 5,
    "polarization_index": 0.58,
    "easy_pct": 72,
    "gray_pct": 18,
    "hard_pct": 10,
    "overreaching_score": 3,
    "overreaching_stage": "for",
    "confidence": "high",
    "active_signals": ["ADAPTATION_DECELERATING", "GRAY_ZONE_EXCESS"],
    "cycle_week": 7,
    "personal_cycle_length_estimate": 6,
    "lt1_hr_estimate": 148
  }
}
```

### AI 허용 언어 예시

```
"최근 8주간 같은 구간에서 심박 효율이 꾸준히 좋아졌습니다.
다만 최근 3주는 개선 속도가 둔화되고 있으며, 
개인 적응 주기(약 6주)를 넘어선 시점입니다.
이 시기에는 훈련 자극의 변화 또는 충분한 회복이 
다음 적응 사이클을 여는 데 도움이 될 수 있습니다.
참고용입니다."
```

### AI 금지 언어

- "훈련 방식을 바꾸세요" (처방)
- "마그네슘이 심박 효율을 개선했습니다" (인과 주장)
- "지금 당장 쉬어야 합니다" (지시)
- 수치 없이 "많이 좋아졌습니다" (막연한 표현)

---

## 15. 관련 문서

| 문서 | 관계 |
|---|---|
| `analysis-model.md` | 상위 아키텍처. Cardio Efficiency Model은 4개 모델 중 하나 |
| `wearable-recovery-spec.md` | P0 Recovery Model 스펙. HR/HRV/수면 ingest 계약 |
| `runner-persona.md` | 이 모델의 1차 타겟 사용자 상세 페르소나 |
| `evidence-library.md` | Zone 2, HR drift, HRR 관련 evidence card 토픽 |
| `domain-model.md` | Supabase 전체 스키마 (workout_sessions 추가 필요) |
