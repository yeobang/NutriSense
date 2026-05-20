# Product Vision — NUTRISENSE

> Direction pivot 2026-05-04. Previous direction (global multilingual OCR supplement-label assistant) survives as a sub-feature. The product is now a wearable-data-first recovery + supplement-stack assistant. See `portfolio-log.md` for the pivot decision.

## One-liner

**NUTRISENSE is a mobile-first AI recovery and supplement-stack assistant for active users — runners, cyclists, lifters, and anyone who exercises and tracks their body.**

## Core product philosophy

The product reads Apple Watch / Apple Health recovery signals (sleep, HR, resting HR, HRV, workouts, optional respiration), takes the user's current supplement stack, factors in profile + conditions + medications + recent subjective state, and produces a daily, conservative, evidence-grounded read of how the body is doing today and which stack items deserve a second look.

Active users already have data — Apple Watch, Garmin, Strava all show numbers. They cannot easily turn those numbers into action. They also take supplements they're not sure about. NUTRISENSE turns the data and the stack into one practical answer per day, without diagnosis and without prescription.

The four-step value loop:

1. **Read recovery** — wearable data + recent state vs the user's own baseline.
2. **Read the stack** — overlap / excess / deficiency / caution flags from a deterministic analyzer.
3. **Ground in evidence** — retrieve curated, pharmacist-/expert-reviewed cards for the active topics.
4. **Explain conservatively** — AI assembles the context and produces uncertainty-aware guidance with a clear professional-consultation flag when warranted.

## What this product is

- A wearable-data-first AI condition assistant
- A supplement-stack manager with deterministic intake / overlap / excess / caution analysis
- An Evidence-Library-backed explanation layer
- A pharmacist-/expert-review-aware safety surface
- Multilingual ingredient normalization (KR / EN / JP / CN) **as a sub-feature** that helps fast supplement-stack input via OCR or imported / foreign products

## What this product is NOT

- A diagnosis, treatment, or medication-management tool
- A medical device or replacement for clinicians
- A supplement shopping marketplace or subscription service
- A general wellness super-app or calorie / fitness tracker
- A "label translator" — multilingual OCR exists, but it is a stack-input convenience, not the identity
- An automatic latest-paper recommender — research enters only via the curated Evidence Library
- A product that claims medical certainty about anything

## Primary target users

NutriSense is for **anyone who exercises and wears an Apple Watch** — not just elite athletes. The core signals (RHR, HRV, sleep, cardiac reserve) are universal. Sport-specific language adapts on top. See `docs/product/sport-persona-system.md` for the full system.

**P0 (first-open) — by sport:**
- 달리기: 입문 마라토너부터 서브-3 준비 러너까지
- 헬스/웨이트: 주 3회 이상 규칙적으로 운동하는 사람
- 일반 활동: 등산, 테니스, 요가 등 Apple Watch 착용 활동인

**P0 — by level:**
- 입문자: 운동 시작 < 6개월. 수치보다 의미가 필요한 사람. "오늘 해도 돼?" 가 전부
- 생활 운동인: 주 3회+ 꾸준히. 간단한 데이터는 이해함. 트렌드에 관심
- 진지한 운동인: 구조적 훈련. 수치와 예측을 원함. 대회 준비 비정기

**P1 확장:**
- 자전거 (로드/MTB/실내): 파워:심박 비율, FTP 추세
- 수영: SWOLF, 거리당 심박
- 트라이애슬론 / 복합 종목
- Garmin 연동 사용자

**공통 문제:**
- 종목과 무관하게 묻는 질문은 같다: "오늘 해도 돼? 나 좋아지고 있어? 영양제가 뭔가 하고 있어?"
- Apple Watch는 데이터를 모으지만 해석을 안 해준다
- 영양제는 별도 앱에 있어서 운동 데이터와 연결이 안 된다

## Core user problem

Active users have lots of data and lots of supplements; neither one tells them what to do today.

- Apple Watch shows HRV, but the user doesn't know what the number means for them.
- Resting HR creeps up, but it's unclear whether it's training load, illness, alcohol, or sleep.
- Their supplement shelf has 6 bottles but the user can't tell which ingredients overlap or whether the magnesium is doing anything.
- They read articles, but jumping from a paper headline to "what to take" is dangerous and unsupported.
- Existing apps are either pure tracking dashboards (no interpretation) or generic chatbots (no grounding).

NUTRISENSE makes the daily read a single screen, grounds AI explanation in curated evidence, and treats the supplement stack as part of the recovery picture — not a separate domain.

## Primary output model

Every "today's read" surface answers **15개의 핵심 질문** across 5 시간 레이어. Full question set: `docs/product/sport-persona-system.md`.

**오늘 (매일 답하는 것):**
1. **오늘 운동 나가도 돼?** — 심박 여유 + HRV + 수면 기반 훈련 판단 (고강도 가능 / 가볍게 / 회복 우선)
2. **얼마나, 어떤 강도로?** — 오늘 심박 여유 기준 강도 가이드 (종목별 언어로)
3. **왜 이 컨디션이야?** — 원인 후보 1~2개 (수면 / 훈련 부하 / HRV)
4. **스택이 겹치거나 문제 있어?** — 결정론적 스택 분석 (overlap / excess / caution)
5. **뭘 점검해야 해?** — 실질적 다음 행동 (수면 / 수분 / 강도 조절 / 전문가 상담)

**이번 주:**
6. **이번 주 어땠어?** — 주간 회복 요약
7. **나 좋아지고 있어?** — 4주 트렌드 방향 (종목별 지표)
8. **어디가 약점이야?** — 가장 개선 여지 있는 신호 1개

**훈련 블록 (4~8주):**
9. **이번 훈련이 효과 있어?** — 블록 내 피트니스 지표 변화
10. **영양제가 뭔가 하고 있어?** — 복용 기간 × 회복 지표 상관 (맥락 제시)
11. **이 피로가 위험한 거야?** — 과훈련 신호 vs 정상 적응 구분
12. **언제 피크야?** — 훈련 부하 곡선 기반 피크 타이밍 예측

**목표 기반:**
13. **목표까지 얼마나 남았어?** — 현재 궤적 vs 목표
14. **언제 달성 가능해?** — 트렌드 외삽 기반 예측 (불확실성 명시)
15. **뭘 바꿔야 해?** — 가장 임팩트 있는 레버 1개

Raw classification codes and raw biometric numbers feed these answers — they are never the answer the user sees. Language adapts by sport × experience level per `docs/product/sport-persona-system.md`.

## First-open scope (NOT a tiny MVP)

The user has been explicit: this is not a 4-week MVP. The first-open release defines the full reading experience.

1. **Apple Health / Apple Watch integration**
   - Sleep stages + duration
   - Heart rate (continuous + resting)
   - HRV
   - Workouts (type, duration, intensity proxy)
   - Optional respiration

2. **User profile**
   - Date of birth, gender
   - Exercise type + frequency
   - Conditions, medications, allergies
   - Pregnancy status
   - Preferred reference source (kdca / nih / cns / mhlw)
   - Recent subjective state input

3. **Supplement stack management**
   - Manual ingredient entry (primary path)
   - OCR-based label entry (fast input sub-feature, multilingual KR/EN/JP/CN)
   - Per-row quantity, unit, daily intake, active/inactive flag
   - Stack edit + history

4. **Supplement analysis (deterministic)**
   - Recommended intake / upper limit comparison via per-source rules (kdca/nih/cns/mhlw)
   - Excess / overlap / deficiency hints
   - Caution flags (conditions, medications, pregnancy, ingredient interactions)

5. **Recovery analysis (deterministic)**
   - 7-day and 14-day baselines vs recent
   - Resting HR elevation detection
   - HRV decrease detection
   - Sleep deficit detection
   - Training-load increase detection
   - Subjective fatigue / stress integration

6. **AI Condition Assistant**
   - Combines wearable recovery analysis + stack analysis + profile + conditions + medications + recent state + Evidence Library cards
   - Conservative, uncertainty-aware, non-diagnostic, non-prescriptive output
   - Safety disclaimer always present

7. **Evidence Library**
   - Curated topic cards from papers, official sources, guidelines, expert-reviewed summaries
   - Per-card: evidence_level, source_type, reviewed_by, review_status, last_reviewed_at
   - AI grounds every claim in cards retrieved by topic / metric / supplement

8. **Pharmacist / expert review layer**
   - Review queue for safety copy, supplement caution rules, medication-supplement caution statements, evidence cards
   - Per-card review states: draft / needs_review / reviewed / rejected
   - User-facing claims gated on `review_status = reviewed`

## Medical and legal safety rules

**Disallowed language (must not be produced or stored as a user-facing string):**
- "This supplement will improve your heart rate."
- "Take magnesium because your HRV is low."
- "Your high heart rate means you have X."
- "Stop / start this medication."
- "This treats your condition."

**Allowed framing:**
- "Your recent recovery indicators look more strained than usual."
- "Consider reviewing sleep, hydration, caffeine, alcohol, and training intensity."
- "Some evidence discusses magnesium in relation to sleep or muscle function, but individual response varies."
- "Because you take medication or have a condition, review this with a healthcare professional."
- "This is informational and not medical advice."

AI output must be conservative, uncertainty-aware, practical, safety-oriented, and non-diagnostic. The disclaimer block is mandatory on every AI surface.

## Sub-feature: multilingual OCR

Multilingual OCR (Korean / English / Japanese / Chinese) survives because it makes supplement-stack input fast and supports imported / foreign / travel products. It is no longer the identity. The OCR pipeline (Image → OCR → Parsing → Normalization) feeds the supplement-stack input path; it does not own the home tab and it does not define the product.

Multilingual ingredient normalization is still a competitive moat — it underwrites the stack analyzer's accuracy across regulator boundaries — but it is presented as "we make adding any label easy", not "we are a label app".

## Competitive positioning

**Differentiators:**
- Wearable-data-first (Apple Watch / Apple Health is a primary input, not an afterthought)
- Active-user focus (runners / cyclists / lifters — not the general wellness market)
- Supplement stack treated as part of the recovery picture, not a separate domain
- AI Condition Assistant grounded in a curated, expert-reviewed Evidence Library
- Pharmacist / expert review layer for safety copy
- OCR + multilingual ingredient normalization as a stack-input feature

**We do not position as:**
- A Pillyze clone or generic supplement analyzer
- A label OCR app
- A health super-app
- A medical device

## Premium differentiation — advanced runner persona

> Added 2026-05-19. This is the most strategically important differentiation layer. See `docs/product/runner-persona.md` for the full persona spec.

Apple Watch, Garmin Connect, and Strava all collect the underlying data. None of them surface it as actionable fitness insight. None connect it to a personalized supplement stack. This is the gap.

**What premium users (serious runners) currently lack:**

| Gap | What they have | What they want |
|---|---|---|
| VO2max trend | Today's number | Which training block improved it and by how much |
| Running economy | Per-workout average pace | Pa:Hr (pace:heart rate) weekly trend — same effort, faster pace |
| Aerobic base | Long run HR data buried in raw workout | Cardiac drift before/after training block — does HR rise less at km 15? |
| Fitness adaptation | Post-workout HR chart | 1-min HR recovery weekly trend (validated VO2max proxy) |
| Threshold fitness | Estimated LT on Garmin | LT HR trend week over week — is the threshold actually moving? |
| Overtraining signal | Rest day recommendation after crash | Early multi-signal warning before the performance drops |
| Stack relevance | Supplements in a separate app | "Your HRV has been low for 10 days. Your stack has no iron source. Here's what the research says." |

**The moat:**
- These users already have 2–7 years of Apple Health / Garmin data. NutriSense can analyze history no new app can replicate cold.
- The connection between wearable-derived fitness metrics (Pa:Hr, HRR, cardiac drift, LT HR) and a personalized supplement stack is unique — no competitor does this.
- Serious runners spend significantly on supplements but have no tool that contextualizes spend against actual recovery and fitness data.
- Word-of-mouth in running communities (Strava clubs, Kakao running groups) is dense and fast.

**Why it's defensible:**
- Requires both a wearable integration layer AND an exercise physiology evidence stream — high implementation cost competitors won't invest in both.
- Evidence cards require sports scientist review — not something a generic AI app can shortcut.
- Per-user VO2max, Pa:Hr, and cardiac drift trends accumulate value over time; the longer they use it, the better the analysis.

**Premium features unlocked by this persona (P1):**
1. Monthly trend view: VO2max, Pa:Hr, HRR, cardiac drift, LT HR
2. Training block labeling + effectiveness attribution
3. Multi-signal overtraining early warning
4. Exercise physiology evidence cards (sports scientist reviewed)
5. Supplement ↔ fitness metric correlation hints (contextual, non-prescriptive)

## Data strategy

We do not assume a complete prebuilt product database, and we do not assume a complete supplement-recovery research base, at first-open.

**Built-in at launch:**
- Apple HealthKit integration
- A small but real Evidence Library populated topic-by-topic through the review queue
- Per-source intake / upper-limit rules (kdca / nih / cns / mhlw)

**Grows from real usage:**
- Supplement stacks (user edits + OCR-confirmed rows)
- Multilingual alias table (user corrections)
- Per-user wearable baselines (history accumulates)
- Evidence Library (expert-reviewed cards added over time)

**Never:**
- Scraped competitor catalogs
- Auto-promoted raw papers into user-facing claims
- Persisted raw biometric streams beyond what's needed for baseline computation and audit

## UX principles summary

1. Mobile-first; native iOS for HealthKit; Android wearable story is secondary.
2. Wearable-first; the home tab is the daily recovery read, not a scan CTA.
3. Understand first, optimize second — explain today's body picture before suggesting changes.
4. Low cognitive load — one daily read screen with drill-down.
5. Conservative by default; uncertainty-aware language ("may", "consider", "review with").
6. Korean UX tone; "~할 수 있습니다" framing.
7. Medical-safe wording; "참고용입니다" disclaimer mandatory.
8. Recent state matters as a peer signal alongside wearable data.
9. OCR is a tool, not the identity.
10. Evidence cards never appear without their evidence_level and review status.

## Release quality requirement

First-open release quality bar (see `release-criteria.md` for the full gate):

- Polished layouts on home / recovery detail / supplement stack / stack item / OCR review / AI panel
- HealthKit permission flow has real screens for granted / partial / denied
- Loading / empty / error / "not enough data yet" states everywhere
- Korean UX tone enforced
- Medical-safe copy on every AI and recovery surface (passes safety review)
- Evidence cards always show evidence_level + review status
- AI output always carries the disclaimer block
- Cross-package work logged in `portfolio-log.md`
