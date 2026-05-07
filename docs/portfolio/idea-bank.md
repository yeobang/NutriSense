# Idea Bank

나중에 포트폴리오, Notion, 기술 회고에 재사용할 수 있는 제품/기술 아이디어 문장을 모은다. 문장은 실제 구현 근거가 있을 때만 추가한다.

## Product Ideas

- NUTRISENSE는 보충제 OCR 앱이 아니라, Apple Health 회복 데이터와 보충제 스택을 함께 읽어 오늘의 몸 상태를 설명하는 recovery + supplement-stack assistant다.
- OCR은 제품의 정체성이 아니라 supplement stack 입력을 빠르게 만드는 sub-feature로 재정의했다.
- 사용자의 원시 HRV, 수면, 심박 숫자를 그대로 보여주기보다 개인 기준선과 불확실성을 함께 반영해 "오늘 무엇을 확인하면 좋은지"로 번역하는 제품 경험을 목표로 한다.
- daily retention의 핵심은 라벨 번역이 아니라 매일 새로 갱신되는 "today's read"다.
- AI assistant는 사용자의 건강 상태를 판단하는 주체가 아니라 deterministic analyzer와 curated evidence를 안전한 언어로 설명하는 레이어다.
- Evidence Library와 pharmacist/expert review queue를 둔 이유는 AI가 최신 논문이나 과장된 건강 주장을 직접 만들지 못하게 하기 위해서다.
- supplement stack 분석은 "추천"보다 "중복, 과다, 주의 신호, 확인할 점"을 보여주는 쪽이 제품 신뢰에 맞다.
- 건강/보충제 UX에서는 "바로 시작하세요"보다 "확인해볼 수 있습니다", "전문가와 상의하세요", "참고용입니다" 같은 보수적 문장이 제품 안전성을 만든다.

## Engineering Ideas

- 여러 AI 개발 도구가 같은 저장소를 다룰 때는 프롬프트보다 공유 문서, 역할 라우팅, 상태 파일, 로그 규칙이 더 안정적인 하네스가 된다.
- `portfolio-log`는 사실 기록으로 두고, `docs/portfolio/*`는 판단 근거와 스토리 재료로 분리하면 감사 가능성과 포트폴리오 활용성을 동시에 얻을 수 있다.
- AI를 core analyzer로 두지 않고 deterministic engine 뒤의 explanation layer로 제한하면, 테스트 가능한 규칙과 유연한 설명을 동시에 얻을 수 있다.
- provider 선택은 모델 품질만이 아니라 quota, latency, 비용, 테스트 가능성까지 포함한 운영 결정이다.
- OCR extraction과 assistant generation provider를 분리하면 각 작업의 quota와 품질 요구사항을 따로 최적화할 수 있다.
- fuzzy matching threshold는 UX 문제가 아니라 안전 문제다. 작은 fixture와 낮은 threshold는 실제 supplement analysis를 위험하게 왜곡할 수 있다.
- health-adjacent product에서는 테스트 커버리지가 "버그 방지"를 넘어 user-facing safety copy를 고정하는 장치가 된다.
- docs drift는 AI agent 프로젝트에서 실제 버그로 이어질 수 있다. 다음 agent가 오래된 문서를 믿고 작업하기 때문이다.
- Supabase migrations, RLS, seed path, live DB verification을 문서화하는 것은 backend 기능 구현만큼 중요하다.
- dev tunnel, native build, provider quota 같은 운영 제약은 MVP에서도 제품 개발 속도를 좌우한다.

## UX Ideas

- recovery read는 raw biometric dashboard가 아니라 사용자가 오늘 훈련 강도, 수면, 수분, 카페인, stack review를 어떻게 조정할지 생각하게 만드는 surface여야 한다.
- HealthKit permission UX는 단순 권한 요청이 아니라 사용자가 어떤 signal이 왜 필요한지 이해하는 onboarding step이다.
- supplement stack 입력은 manual entry를 primary path로 두고, OCR은 빠른 입력 도구로 제공하는 편이 pivot 이후 제품 정체성과 맞다.
- OCR review screen은 Edit / Retake / Pick-from-suggestions를 반드시 제공해야 한다. OCR 결과는 항상 사용자가 확인해야 하는 초안이다.
- result summary의 safety copy는 화면 안에 숨겨진 문자열이 아니라 테스트 가능한 product contract로 다뤄야 한다.

## Portfolio Story Angles

- "OCR 라벨 번역 앱"에서 "wearable recovery + supplement-stack assistant"로 pivot한 제품 전략 사례
- AI coding tools를 여러 개 쓰는 프로젝트에서 shared state, agent routing, skills, portfolio log로 drift를 줄인 하네스 설계 사례
- deterministic analyzer + evidence-grounded AI assistant로 health-adjacent AI output을 제한한 안전 설계 사례
- 사용자의 문제 보고를 출발점으로 backend 500, fuzzy matching, provider quota, mobile test debt를 단계적으로 줄인 reliability 사례
- Supabase schema/RLS/migrations와 FastAPI route/service/test를 함께 진화시킨 backend product infrastructure 사례

