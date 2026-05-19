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

## Premium differentiation — why this persona anchors the product strategy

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
