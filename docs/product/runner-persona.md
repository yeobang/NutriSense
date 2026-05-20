# Runner Persona — NUTRISENSE Premium User Profile

> Created 2026-05-19. This document codifies the advanced runner persona that defines NUTRISENSE's premium differentiation strategy. The persona was defined from direct feedback from a daily Apple Watch / Garmin user who exercises seriously and has specific, unmet needs that current wearable apps do not address.

---

## Who they are

**Name**: 진지한 러너 (The Quantified Athlete)

**Profile:**
- Runs 4–6 days/week, 60–120 km/month
- Has used Apple Watch or Garmin for 2+ years — 7+ years of data is realistic
- Monitors HRV, resting HR, sleep stages, workout summaries daily
- Tracks weekly volume and training blocks deliberately (base → build → peak → taper)
- Takes 2–5 supplements (protein, omega-3, iron or vitamin D, magnesium, B-complex typical)
- Has a goal: sub-3 marathon, half-marathon PR, annual 10K time reduction
- Is not a doctor or exercise scientist but reads running forums, listens to podcasts, and follows evidence-based coaches

**What they already do:**
- Checks Apple Health / Garmin Connect every morning
- Knows what HRV drop feels like after a hard day vs after alcohol
- Notices when resting HR creeps up before a race
- Has heard of VO2max and lactate threshold and understands them at a conceptual level
- Sometimes adjusts supplement intake after heavy training weeks

---

## What Apple Watch and Garmin give them today

Both platforms collect excellent raw data. The problem is interpretation.

| Data available | What the app shows | What's actually missing |
|---|---|---|
| VO2max (Apple Watch estimated) | Today's number | Trend across training blocks — which 4-week block improved it most? |
| Resting HR | Today + 7-day chart | Baseline vs training-load correlation; overtraining pattern detection |
| HRV | Today + trend | Calibrated active-user baseline (not population norm); training adaptation vs stress distinction |
| Workout HR data | Per-workout average | Pa:Hr (pace:heart rate) weekly trend — running economy improving? |
| Long run HR per km | Exists but buried | Cardiac drift — does HR rise less at km 15 vs km 5 after training? |
| 1-min post-workout HR | Exists in raw data | HR recovery trend over weeks (VO2max proxy) |
| Training load | Steps / active kCal | TRIMP or structured load with weekly trend and overtraining threshold |
| Sleep | Duration + stages | Multi-signal correlation: sleep quality × training load × next-day HRV |

**Core pain point**: The data is there. The interpretation is not.

Current apps give a number. The user wants to know: *Is this good for me, given my training? Is it improving? What should I do today?*

---

## 핵심 신호: 심박 여유 (Cardiac Reserve)

페르소나 제공자가 명확히 짚은 포인트 — 개별 지표보다 **수면 심박과 역치 심박 사이의 간격 변화**가 가장 중요하다.

```
심박 여유 = 역치 심박(LT HR) − 안정시 심박(RHR, 수면 중)

간격이 넓어지는 추세  → 적응 중, 훈련 가능
간격이 갑자기 좁아짐  → 피로 누적, 과훈련 위험, 강도 낮춰야 함
```

이 하나의 복합 신호가 "오늘 운동 나가도 되냐"는 질문에 가장 직접적인 답을 준다. HRV나 RHR 단독보다 훨씬 정확한 이유:
- RHR만 봐서는 탈수인지 피로인지 모름
- 역치 심박도 함께 내려가고 있다면 → 명확히 몸이 닫혀 있는 상태

**앱이 매일 답해야 하는 질문**:
> "오늘 나가도 돼? 얼마나 해야 해? 왜?"

이 질문에 데이터 기반으로 신뢰도 있게 답하는 것이 NutriSense의 핵심 가치 제안.

## The 5 metrics they wish existed (grounded in reference charts)

These are the specific insights the persona provider described. Each represents a gap between what wearable apps track and what they surface.

### 1. VO2max trend across training blocks
**What they want**: Not just "your VO2max is 51.0." They want: *"Your VO2max rose from 48.0 to 51.0 over 8 weeks. The base phase (W2–W4) contributed 0.5 and the intensity phase (W5–W8) contributed 2.5. Your build phase was your most effective period."*

**Why it matters**: Training block effectiveness. Knowing which type of training moved the needle most helps plan the next cycle. Apple Watch shows VO2max but never correlates it to the training block structure.

### 2. Weekly average Pa:Hr trend (running economy)
**What they want**: *"Over the past 8 weeks, at the same heart rate (145 bpm), your pace improved from 5:20/km to 4:85/km. Running economy is trending up."*

**Why it matters**: Pa:Hr (pace divided by heart rate) is the single best proxy for running economy — how efficiently the body converts effort into speed. When this improves, the runner is adapting without working harder. Current apps never surface this as a weekly trend.

### 3. Long run cardiac drift reduction
**What they want**: *"In March your HR at km 15 was 167 bpm. In May it's 156 bpm at the same pace. Cardiac drift improved by 11 bpm — your aerobic base has strengthened."*

**Why it matters**: Cardiac drift (HR rising during a sustained-pace long run) is a direct measure of aerobic efficiency at endurance distances. A reduction over a training block means the cardiovascular system is adapting to sustained effort. Sub-3 marathon runners care deeply about this.

### 4. Heart rate recovery (HRR) improvement trend
**What they want**: *"Your 1-minute post-exercise HR recovery improved from 18 bpm in week 1 to 33 bpm in week 8. This is a strong fitness adaptation signal."*

**Why it matters**: HRR (the drop in HR in the first 60 seconds after stopping) is a well-validated VO2max proxy and training adaptation marker. A consistent upward trend confirms the training is working. No current consumer app surfaces this as a week-over-week trend.

### 5. Lactate threshold HR improvement
**What they want**: *"Your estimated lactate threshold HR moved from 165 bpm (W1) to 171 bpm (W8). You can now sustain a harder effort at the same metabolic cost."*

**Why it matters**: LT HR is the most practically useful threshold for pacing and training zone calibration. Garmin and Apple Watch estimate it but rarely show a trend or explain its significance. Runners preparing for sub-3 want to see LT HR climbing.

---

## What they wish the monthly view showed

A single monthly view that answers:

```
Monthly performance dashboard (rolling 4-week)
├── VO2max trajectory         — which training type drove the gain
├── Average Pa:Hr             — running economy trend
├── Cardiac drift             — long-run aerobic efficiency
├── LT HR estimate            — threshold pace improvement
├── HR recovery (1-min HRR)   — post-exercise adaptation
├── Training load             — weekly kJ or TRIMP
├── HRV baseline              — recovery quality
├── Sleep quality             — REM + deep sleep averages
└── Long-run pace retention   — can they hold pace in the final 30%

→ Derived insights
   ├── Overtraining entry point     — when did multiple signals diverge?
   ├── Sub-3 proximity indicator    — trend projection vs goal pace
   ├── Recovery block effectiveness — did recovery week actually restore baselines?
   ├── Optimal interval dose        — which interval weeks correlated with gains?
   └── High-intensity accumulation limit — where did performance stop improving?
```

---

## How this connects to supplement decisions

This is NUTRISENSE's unique angle — no wearable app makes this connection.

| Runner signal | Supplement relevance |
|---|---|
| HRR stalling (plateau in fitness adaptation) | Iron status check (endurance + iron depletion link); vitamin D |
| Cardiac drift not improving despite training | Electrolyte sufficiency; magnesium for muscle efficiency |
| HRV chronically low despite low training load | Magnesium + sleep; omega-3 inflammatory context |
| VO2max plateau after intensity block | B-complex (energy metabolism); iron (oxygen transport) |
| LT HR not improving despite consistent training | Protein timing and adequacy; iron status |
| Training load spike + poor sleep | Magnesium; glycogen/carbohydrate adequacy (not supplement, but flagged) |
| Recovery HR slower than expected | Overall recovery stack review; stress management |

The connection is not prescriptive ("take iron because your VO2max is flat"). It is contextual: *"You've had 3 weeks of high training load. Your HRV is trending down. Iron status is sometimes discussed in endurance context — your stack currently has no iron source. Consider asking your doctor about a ferritin check."*

---

## What this persona needs from NutriSense

1. **Multi-week trend reading**, not just today's snapshot
2. **Training-block framing** — label phases (base / build / peak / taper) and show which metrics moved in each
3. **Active-user calibration** — counter Apple Health's default "rest more" tone. This user knows when a HRV dip is normal load. NutriSense should know too.
4. **Running economy metrics** (Pa:Hr, HRR, cardiac drift) surfaced as weekly averages, not buried in raw data
5. **Supplement ↔ recovery correlation hints** — non-prescriptive, evidence-grounded, specific to the user's stack
6. **Overtraining early warning** — not after the crash, but when 2–3 signals start diverging before the athlete feels it

---

## Premium Intelligence Layer — 6 Questions Only NutriSense Can Answer

> 아래 6개 질문은 30년차 마라토너 관점에서 정리한 **프리미엄 세로축**이다. Apple Watch, Garmin, Strava 모두 데이터는 있지만 이 질문에 답하지 못한다. 누적 데이터 + 종목 특화 해석 + 개인 보정이 함께 있어야 가능한 분석이다. 이것이 NutriSense의 고급화 전략의 핵심이다.

---

### Q1. 레이스 데이에 내가 얼마 나오냐?
**"내 현재 체력으로 이번 대회에서 몇 시간 나올 수 있어?"**

| 항목 | 내용 |
|---|---|
| 필요한 신호 | LT HR 현재 추정치, Pa:Hr 최근 4주 평균, Apple Watch VO2max, 최근 장거리 심박 드리프트, 훈련 부하 누적 |
| 계산 방법 | LT HR → 역치 페이스 환산 → 마라톤 페이스 예측 공식 (ex. LT pace × 1.07–1.12) + Pa:Hr 보정. 드리프트가 낮을수록 유리한 계수 적용 |
| 왜 프리미엄인가 | 단일 숫자(VO2max)가 아닌 복합 신호 기반 개인화 예측. Apple Watch는 VO2max만 보여주고 레이스 예측은 없음. Garmin은 Race Predictor 있지만 개인 보정 없음 |
| 불확실성 처리 | "현재 추세가 유지된다면 3시간 12분–3시간 18분 구간 내 완주 가능성이 높습니다" — 구간 예측 + 신뢰도 명시 |
| 구현 의존성 | LT HR 추정 (wearable-recovery-spec P1), Pa:Hr 4주 평균, VO2max Apple HealthKit 동기화 |

---

### Q2. 내가 언제 피크냐?
**"지금 훈련 패턴대로라면 언제 가장 빠른 기록을 낼 수 있어?"**

| 항목 | 내용 |
|---|---|
| 필요한 신호 | HRV 회복 패턴 (주간 베이스라인 회복 속도), 훈련 부하 곡선 (급성 부하 / 만성 부하 비율), Pa:Hr 개선 속도, VO2max 변화 기울기 |
| 계산 방법 | 훈련 부하 피트니스 곡선 (CTL/ATL 모델 단순화 버전) → 피크 타이밍 예측. HRV 회복 속도가 빠를수록 테이퍼 기간 단축 가능 |
| 왜 프리미엄인가 | 훈련 피크 타이밍 예측은 어떤 소비자 앱도 하지 않음. Garmin Training Readiness는 오늘 컨디션만 봄. 개인 HRV 회복 속도 + 부하 곡선 결합은 유일 |
| 불확실성 처리 | "현재 부하 곡선과 회복 속도를 기준으로 4–6주 후가 피크로 보입니다. 대회가 그보다 빠르면 테이퍼 타이밍 조정을 고려하세요" |
| 구현 의존성 | 훈련 부하 주간 TRIMP/TSS 근사, HRV 7일 이동 베이스라인, 3개월+ 누적 데이터 |

---

### Q3. 이 피로가 부상 전조냐, 그냥 적응이냐?
**"지금 힘든 게 훈련이 잘 되고 있는 거야, 아니면 위험한 거야?"**

| 항목 | 내용 |
|---|---|
| 필요한 신호 | HRV 드롭 패턴 (갑작스러운 vs 점진적), 심박 여유 (LT HR − RHR) 축소 속도, HRR 저하 속도, 주간 훈련 부하 변화율, 수면 질 동반 변화 여부 |
| 계산 방법 | 정상 적응 패턴: HRV 점진적 드롭 → 회복일 후 반등 → 베이스라인 상회. 과훈련/부상 전조: 반등 없이 7일+ 연속 저하 + 심박 여유 좁아짐 + 수면 질 동반 하락. 개인 히스토리와 패턴 매칭 |
| 왜 프리미엄인가 | 패턴 매칭은 개인 누적 데이터 없이는 불가. 30년차 러너는 자신의 피로 패턴을 경험으로 알지만 데이터 기반 확인은 못함. NutriSense는 과거 피크 직전 패턴 vs 부상 직전 패턴을 비교 가능 |
| 불확실성 처리 | "현재 HRV 패턴은 지난 11월 고강도 블록과 비슷합니다. 그때는 2일 회복 후 반등했어요. 이번에도 비슷하게 반응할 가능성이 있지만, 수면이 더 나빠진다면 주의가 필요합니다" |
| 구현 의존성 | 3개월+ 개인 HRV/RHR 히스토리, 과거 훈련 부하 기록, 부상 이력 사용자 입력 (optional) |

---

### Q4. 나한테 실제로 효과 있는 훈련이 뭐야?
**"템포런이 나한테 맞아, 인터벌이 맞아? 어떤 훈련 블록에서 실제로 성장했어?"**

| 항목 | 내용 |
|---|---|
| 필요한 신호 | 훈련 유형별 분류 (워크아웃 타입 태깅: Z2 장거리 / 템포 / 인터벌 / 회복), 각 블록 전후 VO2max 변화, Pa:Hr 개선 기울기, HRR 변화 |
| 계산 방법 | 훈련 블록 유형 × 결과 지표 상관 분석. "인터벌 비중이 높은 8주 블록에서 VO2max +1.8 향상. 같은 기간 Z2 중심 블록에서는 +0.3" 형태의 개인 반응 프로파일 |
| 왜 프리미엄인가 | 개인 훈련 반응 분석은 누적 데이터 없이 불가. 표준 훈련 계획은 모집단 평균을 따르지만, 개인마다 Z2 vs 인터벌 반응이 다름. 이를 본인 데이터로 확인하는 앱은 없음 |
| 불확실성 처리 | 샘플 수가 적을 때 "아직 데이터가 2개 블록뿐이라 확신할 수 없지만, 지금까지는 인터벌 중심 블록이 더 효과적이었습니다" |
| 구현 의존성 | 6개월+ 데이터, 훈련 블록 라벨링 (사용자 or 자동 감지), HealthKit 워크아웃 유형 |

---

### Q5. 나이 들면서 어디가 먼저 떨어지고 있어?
**"올해 기록이 작년보다 나쁜 게 나이 때문이야, 훈련 부족 때문이야?"**

| 항목 | 내용 |
|---|---|
| 필요한 신호 | 연도별 VO2max 추이, HRR 연도별 추이, 심박 여유 연도별 변화, 훈련 부하 대비 회복 속도 변화, Pa:Hr 연도별 평균 |
| 계산 방법 | 동일 훈련 부하 기간 비교 시 VO2max / HRR / Pa:Hr 연도별 회귀 기울기 추출. "훈련량이 비슷한 구간에서 VO2max 기울기: -0.3/년, HRR 기울기: -1.2bpm/년" |
| 왜 프리미엄인가 | 다년도 누적 데이터 보유자만 가능. Apple Watch가 2016년부터 있어도 이 분석을 해주는 앱 없음. 나이 관련 저하와 훈련 효과를 분리하는 것은 운동 노인학 전문 지식 필요 |
| 불확실성 처리 | "3년 데이터 기준, 훈련 부하가 비슷한 시기를 비교하면 VO2max는 연 0.5 감소 추세입니다. 이는 나이별 예상 범위(0.5–1.0/년) 내입니다. HRR은 오히려 개선되고 있어 심폐 효율은 유지 중입니다" |
| 구현 의존성 | 3년+ 데이터, 생년월일 프로필, 연령별 운동 생리학 기준값 (evidence card 필요) |

---

### Q6. 영양제가 실제로 뭔가 하고 있어?
**"마그네슘 먹기 시작한 이후로 실제로 수면이 나아졌어? 아이언 먹고 나서 회복이 빨라졌어?"**

| 항목 | 내용 |
|---|---|
| 필요한 신호 | 보충제 복용 시작/중단 날짜 (스택 이력), 복용 전후 수면 딥슬립 비율, HRV 7일 평균, HRR 추이, 훈련 부하 (혼란변수 통제) |
| 계산 방법 | 복용 시작일 전후 14일 창 비교. 훈련 부하가 비슷한 기간을 대조군으로 선택. "마그네슘 복용 시작 후 2주 딥슬립 비율: +8%. 같은 훈련 부하 기간과 비교하면 통계적으로 의미 있는 차이입니다" |
| 왜 프리미엄인가 | 보충제 ↔ 웨어러블 신호 연결은 현재 어떤 앱도 하지 않음. 이것이 NutriSense의 가장 독보적인 기능 — 보충제 스택과 회복 데이터를 하나의 타임라인으로 보는 것 |
| 불확실성 처리 | "이 패턴이 마그네슘 때문인지, 그 기간의 훈련 부하 감소 때문인지 단정할 수 없습니다. 참고용으로만 보세요. 훈련 강도가 비슷했던 구간과 비교하면 수면 개선이 더 명확합니다" — 상관관계 이상 주장 금지 |
| 구현 의존성 | 스택 이력 타임스탬프 (복용 시작/중단 날짜 저장), 수면 스테이지 데이터, HRV 일별 로그, Evidence Library 카드 연결 |

---

### 프리미엄 레이어 요약 — 왜 이게 고급화 전략인가

| 특성 | 일반 질문 (15개 framework) | 프리미엄 질문 (6개) |
|---|---|---|
| 시간축 | 오늘 / 이번 주 / 목표 기반 | 블록 × 연도 × 생애 추이 |
| 필요 데이터 | 최근 7–30일 | 3개월–수년 누적 |
| 개인화 수준 | 종목 × 레벨 언어 적응 | 개인 반응 프로파일링 |
| 경쟁 대안 | Apple Health, Garmin Connect | 없음 |
| 가치 인식 | "편리하다" | "이거 없이 못 한다" |
| 적합 사용자 | 모든 활동 사용자 | 3개월+ 데이터 보유 진지한 사용자 |

이 6개 질문은 **구독 유지의 이유**다. 15개 기본 질문이 앱을 열게 만든다면, 프리미엄 6개 질문은 앱을 끊지 못하게 만든다.

---



This persona represents NUTRISENSE's highest-value user and its clearest moat:

- **Data depth**: They already have 2–7 years of Apple Watch/Garmin data. NutriSense can analyze history no new app can replicate.
- **Supplement spend**: Serious runners spend significantly on supplements but have no tool that contextualizes spend against actual recovery data.
- **Willingness to pay**: A tool that tells a runner "your LT HR has improved 6 bpm in 8 weeks — here's what your stack contributed" is clearly worth a premium subscription.
- **Word of mouth**: Running communities are information-dense. A tool that a data-literate runner trusts becomes a recommendation in Strava clubs, running podcasts, and kakao running groups.
- **Competitive moat**: Apple Fitness+, Garmin Connect, and Strava all have the data but none connect it to a personalized supplement stack. No supplement app has the wearable integration depth.

---

## Evidence gap this persona reveals

Current evidence library covers: HRV, RHR, sleep, training load (basic), supplement-recovery basics.

**Missing for this persona (exercise physiology evidence stream):**
- `vo2max_training_block_adaptation` — which training types improve VO2max; evidence for block periodization
- `pa_hr_running_economy` — Pa:Hr as a running economy proxy; literature on aerobic efficiency improvement
- `hr_recovery_vo2max_proxy` — HRR as a fitness and VO2max marker; training response norms
- `cardiac_drift_aerobic_base` — what cardiac drift means, what reduces it, training block evidence
- `lactate_threshold_training_adaptation` — LT HR as endurance marker; what moves the threshold
- `overtraining_syndrome_multi_signal` — multi-metric overtraining detection; early warning pattern evidence
- `training_periodization_fitness_outcomes` — base/build/peak/taper block structure and fitness gains
- `interval_load_vo2max_improvement` — evidence for interval vs tempo vs Z2 for VO2max gains

These require a **sports science / exercise physiology review gate**, distinct from the pharmacist gate used for supplement safety claims.

---

## Implementation priority

| Feature | Priority | Dependency |
|---|---|---|
| Monthly trend view (VO2max, Pa:Hr, HRR) | P1 | `wearable_daily_metrics` workout data; Apple Watch VO2max sync |
| Cardiac drift per long-run analysis | P1 | Per-workout HR/km stream from HealthKit |
| Training block labeling (base/build/peak/taper) | P1 | User-defined or auto-detected from load patterns |
| LT HR estimation trend | P1 | Workout HR distribution analysis |
| Exercise physiology evidence cards | P1 | Sports scientist review gate |
| Supplement ↔ recovery correlation hints | P2 | P1 metrics + evidence cards reviewed |
| Overtraining multi-signal early warning | P2 | 3+ metrics trending simultaneously |
| Sub-3 proximity indicator | P3 | LT HR + Pa:Hr + VO2max trend combined |

---

## Reference material

The 5 reference charts in `reference/` directory illustrate the target output visualizations:
- `vo2max-training-blocks.png` — VO2max across 8-week block with phase shading
- `lactate-threshold-hr-improvement.png` — LT HR weekly trend
- `heart-rate-recovery-improvement.png` — 1-min HRR weekly trend
- `same-hr-faster-pace.png` — Pa:Hr weekly average (running economy)
- `long-run-cardiac-drift-reduction.png` — Before/after cardiac drift comparison

These were provided by the persona source user as examples of the insights they wish their wearable app surfaced.
