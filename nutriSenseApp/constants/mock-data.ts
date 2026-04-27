export type RecommendationBucket = 'reduce' | 'keep' | 'consider';

export const mockOverview = {
  overallStatus: 'attention_needed',
  score: 78,
  reportDate: '오늘 오전 9:41',
  lifeStage: '임신 준비 단계',
  activeWarnings: 3,
  stackCount: 6,
  monthlyCost: '$128',
  potentialSavings: '월 $34',
  confidenceLabel: '검토 메모가 포함된 결정론적 요약',
  summary:
    '현재 기록된 섭취 내역 기준으로 비타민 D와 아연은 중복될 수 있고, 철분과 마그네슘은 목표치보다 낮을 수 있습니다.',
};

export const mockRecommendations = {
  reduce: [
    {
      id: 'reduce-vitamin-d',
      title: '비타민 D 중복',
      product: 'Vitamin D3 2000 IU + Multivitamin',
      reason:
        '두 제품을 모두 매일 복용하면 기준 목표치를 넘을 가능성이 있습니다.',
      impact: '월 $12 절감 가능',
      timing: '하나는 아침 식사와 함께 유지',
      confidence: '높은 신뢰도',
    },
    {
      id: 'reduce-zinc',
      title: '아연 공급원 중복',
      product: '이뮤니티 블렌드 + 데일리 멀티',
      reason:
        '두 제품 모두 아연을 포함하고 있어 총량이 상한 범위에 가까워집니다.',
      impact: '월 $8 절감 가능',
      timing: '저녁 블렌드부터 제거 검토',
      confidence: '검토 필요',
    },
  ],
  keep: [
    {
      id: 'keep-omega',
      title: 'Omega-3',
      product: 'Omega-3 1000 mg',
      reason: '현재 섭취량은 기록된 목표와 복용 타이밍에 잘 맞는 편입니다.',
      impact: '현재 루틴 유지에 도움',
      timing: '점심과 함께 복용하면 부담이 적습니다',
      confidence: '안정적',
    },
    {
      id: 'keep-b12',
      title: 'Vitamin B12',
      product: 'B-Complex',
      reason: '현재 기록된 루틴 기준으로 적정 범위 안에 있습니다.',
      impact: '변경 필요 없음',
      timing: '아침 복용이 잘 맞고 있습니다',
      confidence: '안정적',
    },
  ],
  consider: [
    {
      id: 'consider-iron',
      title: '철분',
      product: '기록된 섭취량이 목표보다 낮을 수 있음',
      reason:
        '현재 스택에는 이 생애주기 맥락에 맞는 충분한 철분 공급원이 보이지 않습니다.',
      impact: '추가 전 전문가와 상의 권장',
      timing: '추가 시 칼슘과 시간 분리',
      confidence: '기준값 기반',
    },
    {
      id: 'consider-magnesium',
      title: '마그네슘',
      product: '저녁 보충 후보',
      reason: '현재 섭취량이 기준 목표보다 낮아 보입니다.',
      impact: '루틴 균형 개선 가능성',
      timing: '저녁 복용, 철분과 2시간 간격',
      confidence: '기준값 기반',
    },
  ],
};

export const mockWarnings = [
  {
    id: 'warn-1',
    severity: 'high',
    title: '비타민 D 총량이 목표를 초과할 수 있습니다',
    detail: '두 영양제에서 함께 기록되었습니다. 둘 다 매일 유지하기 전에 검토하세요.',
  },
  {
    id: 'warn-2',
    severity: 'medium',
    title: '칼슘이 철분 흡수를 낮출 수 있습니다',
    detail: '가능하면 두 복용 시간을 분리하세요.',
  },
  {
    id: 'warn-3',
    severity: 'medium',
    title: '비오틴은 일부 검사 결과에 영향을 줄 수 있습니다',
    detail: '상담용 리포트에 함께 표시하세요.',
  },
];

export const mockTimingGuidance = [
  { id: 'timing-1', time: '아침', label: 'B-Complex', note: '현재 에너지 중심 루틴에는 이른 시간 복용이 잘 맞습니다.' },
  { id: 'timing-2', time: '점심', label: 'Omega-3', note: '식사와 함께 복용하면 부담을 줄일 수 있습니다.' },
  { id: 'timing-3', time: '저녁', label: 'Magnesium', note: '추가 시 철분과 2시간 이상 간격을 두세요.' },
];

export const mockHistory = [
  { month: '1월', supplements: 8, warnings: 5, score: 61 },
  { month: '2월', supplements: 7, warnings: 4, score: 67 },
  { month: '3월', supplements: 6, warnings: 3, score: 74 },
  { month: '4월', supplements: 6, warnings: 3, score: 78 },
];

export const mockSupplementStack = [
  {
    id: 'supp-1',
    name: '데일리 에센셜 멀티',
    brand: '노스웰',
    dose: '캡슐 2정',
    timing: '아침',
    status: 'reduce' as RecommendationBucket,
    category: '종합비타민',
    monthlyCost: '$24',
  },
  {
    id: 'supp-2',
    name: 'Vitamin D3 2000 IU',
    brand: '네이처 메이드',
    dose: '소프트젤 1정',
    timing: '아침',
    status: 'reduce' as RecommendationBucket,
    category: 'Vitamin D',
    monthlyCost: '$12',
  },
  {
    id: 'supp-3',
    name: 'Omega-3 1000 mg',
    brand: '노르딕 내추럴스',
    dose: '소프트젤 1정',
    timing: '점심',
    status: 'keep' as RecommendationBucket,
    category: '지방산',
    monthlyCost: '$28',
  },
  {
    id: 'supp-4',
    name: 'B-Complex',
    brand: '퓨어 인캡슐레이션즈',
    dose: '캡슐 1정',
    timing: '아침',
    status: 'keep' as RecommendationBucket,
    category: '비타민 B군',
    monthlyCost: '$19',
  },
  {
    id: 'supp-5',
    name: '철분 보충 후보',
    brand: '아직 기록되지 않음',
    dose: '검토 필요',
    timing: '칼슘과 시간 분리',
    status: 'consider' as RecommendationBucket,
    category: '미네랄',
    monthlyCost: '--',
  },
];

export const mockNutrientBreakdown = [
  {
    id: 'nutrient-vitamin-d',
    name: 'Vitamin D',
    percent: 132,
    status: 'reduce',
    current: '2640 IU',
    target: '2000 IU',
    upperLimit: '4000 IU',
    sources: ['데일리 에센셜 멀티', 'Vitamin D3 2000 IU'],
    note: '현재 프로필 기준으로 기록된 섭취량이 선호 목표를 넘을 수 있습니다.',
  },
  {
    id: 'nutrient-iron',
    name: '철분',
    percent: 42,
    status: 'consider',
    current: '7.5 mg',
    target: '18 mg',
    upperLimit: '45 mg',
    sources: ['데일리 에센셜 멀티'],
    note: '선택된 생애주기 맥락 기준으로 현재 스택은 다소 부족해 보입니다.',
  },
  {
    id: 'nutrient-omega',
    name: 'Omega-3',
    percent: 86,
    status: 'keep',
    current: '1380 mg',
    target: '1600 mg',
    upperLimit: '고정 상한 없음',
    sources: ['Omega-3 1000 mg'],
    note: '현재 루틴은 기록된 목표와 잘 맞는 편입니다.',
  },
  {
    id: 'nutrient-magnesium',
    name: '마그네슘',
    percent: 51,
    status: 'consider',
    current: '190 mg',
    target: '375 mg',
    upperLimit: '보충제 기준 350 mg',
    sources: ['데일리 에센셜 멀티'],
    note: '저녁 보충 여부는 전문가와 함께 검토할 가치가 있습니다.',
  },
];

export const mockReportStory = {
  mainIssue: {
    title: '가장 중요한 이슈',
    headline: '비타민 D 중복이 가장 먼저 검토할 항목입니다.',
    detail:
      '두 제품이 같은 영양소 총량에 함께 기여하고 있습니다. 스택 전체를 해치지 않으면서 불필요한 섭취와 지출을 줄일 수 있는 가장 큰 기회입니다.',
    priority: '높은 우선순위',
    confidence: '높은 신뢰도',
  },
  keyFindings: [
    '두 제품 사이에 비타민 D 중복 가능성이 있습니다',
    '현재 루틴에서는 아연 중복이 불필요할 수 있습니다',
    '선택한 생애주기 맥락 기준으로 철분이 부족해 보입니다',
    '마그네슘은 저녁 보충 관점에서 검토할 가치가 있습니다',
  ],
  discussionPoints: [
    '현재 두 비타민 D 공급원을 모두 유지할 필요가 있는지 검토하세요',
    '현재 계획에서 철분 보충이 적절한지 확인하세요',
    '칼슘과 철분 복용 시간을 분리해야 하는지 점검하세요',
  ],
  summaryBlocks: [
    {
      id: 'summary-reduce',
      title: '먼저 줄이기',
      body: '안정적인 항목을 조정하기 전에 중복 비타민 D를 먼저 줄이세요.',
      tone: 'reduce' as const,
    },
    {
      id: 'summary-timing',
      title: '타이밍 조정',
      body: '칼슘과 철분 보충 후보는 최소 2시간 간격을 두세요.',
      tone: 'timing' as const,
    },
    {
      id: 'summary-savings',
      title: '예상 절감',
      body: '중복 제품을 줄이면 월 $34 절감할 수 있습니다.',
      tone: 'savings' as const,
    },
  ],
};

export const mockOcrScenarios = {
  success: {
    overallConfidence: 0.92,
    title: '높은 신뢰도 스캔',
    note: '대부분의 줄이 명확하게 인식되었습니다. 저장 전에 검토하세요.',
  },
  review: {
    overallConfidence: 0.76,
    title: '검토 필요',
    note: '일부 성분은 저장 전에 확인이 필요할 수 있습니다.',
  },
  failure: {
    overallConfidence: 0.48,
    title: '낮은 신뢰도 결과',
    note: '라벨을 충분히 선명하게 읽지 못했습니다. 직접 수정하거나 다시 촬영하세요.',
  },
};
