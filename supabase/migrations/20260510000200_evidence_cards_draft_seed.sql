-- =============================================================================
-- Migration: 20260510000200_evidence_cards_draft_seed
-- Purpose  : Seed 30 candidate evidence cards in review_status='draft' so
--            the pharmacist / nutritionist review queue has real work to
--            start on. Covers every topic the recovery-1.1.0 engine emits
--            via _EVIDENCE_TOPICS_BY_CODE.
-- Author   : Claude Code
-- Date     : 2026-05-10
--
-- Context (see docs/product/portfolio-log.md "Recovery → Evidence
-- orchestration" + the daily subjective-state prompt):
--   - The engine emits up to 13 caution codes mapping to ~12 topics. The
--     live evidence library currently has 8 cards; this seed adds 30
--     more so first-open coverage is broad enough that strained-day
--     readings rarely surface "no evidence available yet".
--   - All cards land as review_status='draft'. RLS only exposes 'reviewed'
--     rows to authenticated users, so seeding draft never leaks unverified
--     content. Pharmacist promotes them to 'reviewed' after vetting.
--   - source_references is intentionally a placeholder — pharmacist must
--     attach real citations during review. The migration must NOT pretend
--     to cite specific papers we haven't verified.
--   - Idempotent: each row inserted only when no other draft/reviewed card
--     with the same (topic, claim) tuple exists. Re-running the migration
--     never duplicates.
--
-- Korean-only per the wearable-first product direction (CLAUDE.md). When
-- the product expands beyond KR, add language column + translation rows
-- in a follow-up migration.
-- =============================================================================

-- Helper: insert one draft card if no row with the same (topic, claim) exists.
DO $$
DECLARE
    seeds JSONB := $seeds$
[
  {"topic": "low_hrv",
   "claim": "HRV가 평소보다 낮을 때는 회복이 부족하거나 자율신경 활동이 균형을 잃었을 가능성이 있어요. 단일 수치보다 여러 날의 추세를 함께 보세요.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["review_sleep", "review_training_intensity", "review_alcohol"]},
  {"topic": "low_hrv",
   "claim": "수면 직후 HRV는 측정 시점에 따라 크게 달라질 수 있어요. 같은 시간대(예: 기상 직후)에 측정한 값을 비교해야 합니다.",
   "evidence_level": "consensus_guideline", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["review_measurement_timing"]},
  {"topic": "low_hrv",
   "claim": "운동 강도를 갑작스럽게 늘린 후 며칠간 HRV가 떨어지는 것은 흔한 적응 반응일 수 있어요. 1~2주 추세가 회복되지 않으면 점검이 필요합니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms", "training_load_7d"],
   "recommended_response": ["review_training_volume", "increase_recovery_days"]},
  {"topic": "elevated_resting_hr",
   "claim": "안정시 심박이 평소보다 5% 이상 높으면 수분 부족, 회복 부족, 또는 가벼운 감염 신호일 수 있어요.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["resting_hr_bpm"],
   "recommended_response": ["review_hydration", "review_sleep"]},
  {"topic": "elevated_resting_hr",
   "claim": "여러 날 연속 안정시 심박이 높아지면 면역 부담 또는 과훈련을 의심할 수 있어요. 컨디션이 회복되지 않으면 운동을 줄이고 휴식을 우선하세요.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["resting_hr_bpm"],
   "recommended_response": ["review_training_intensity", "professional_review_if_persistent"]},
  {"topic": "elevated_resting_hr",
   "claim": "전날 늦은 시간 카페인·알코올 섭취 또는 수면 부족도 다음날 안정시 심박 상승의 흔한 원인입니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["resting_hr_bpm"],
   "recommended_response": ["review_caffeine_timing", "review_alcohol", "review_sleep"]},
  {"topic": "insufficient_sleep",
   "claim": "성인 권장 수면은 7~9시간이며, 6시간 이하가 반복되면 인지·면역·운동 회복 모두에 영향이 누적될 수 있어요.",
   "evidence_level": "consensus_guideline", "source_type": "clinical_guideline",
   "supplement_note": null,
   "related_metrics": ["sleep_hours"],
   "recommended_response": ["review_sleep", "review_caffeine_timing"]},
  {"topic": "insufficient_sleep",
   "claim": "잠자리에 들기 전 1시간 화면 노출은 멜라토닌 분비를 지연시켜 수면 시작을 늦출 수 있어요.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["sleep_hours"],
   "recommended_response": ["review_screens_before_bed"]},
  {"topic": "insufficient_sleep",
   "claim": "야간 알코올은 수면 시작은 빠르게 하지만 깊은 수면(deep sleep)과 REM을 줄여 회복 질을 떨어뜨립니다.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["sleep_hours", "deep_sleep_hours"],
   "recommended_response": ["review_alcohol"]},
  {"topic": "caffeine_and_sleep",
   "claim": "카페인 반감기는 약 5~6시간으로 개인차가 크며, 오후 늦게 섭취하면 입면 시간과 깊은 수면이 영향을 받을 수 있어요.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["sleep_hours", "deep_sleep_hours"],
   "recommended_response": ["review_caffeine_timing"]},
  {"topic": "caffeine_and_sleep",
   "claim": "취침 6시간 전부터 카페인 섭취를 줄이면 수면 시작과 총 수면 시간이 개선될 수 있다는 연구 결과가 있어요.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": "프리워크아웃·에너지 음료에도 카페인이 포함됩니다.",
   "related_metrics": ["sleep_hours"],
   "recommended_response": ["review_caffeine_timing", "review_pre_workout_supplements"]},
  {"topic": "training_load_increase",
   "claim": "주간 훈련량을 한 번에 30% 이상 늘리면 부상 위험이 통계적으로 증가합니다. 점진적 증가(주당 10% 이내)가 권장돼요.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["training_load_7d"],
   "recommended_response": ["review_training_volume"]},
  {"topic": "training_load_increase",
   "claim": "고강도 훈련이 늘어난 주에는 회복일·저강도 회복 운동을 의식적으로 배치하면 누적 피로를 관리할 수 있어요.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["training_load_7d"],
   "recommended_response": ["increase_recovery_days", "include_low_intensity_sessions"]},
  {"topic": "training_load_increase",
   "claim": "훈련량 증가 시기에는 단백질 1.6~2.2 g/kg, 탄수화물 충분량을 유지하는 것이 회복 지표와 연관됩니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": "체중·운동 종목·건강 상태에 따라 달라지므로 영양 전문가 상담이 도움이 됩니다.",
   "related_metrics": ["training_load_7d"],
   "recommended_response": ["review_nutrition", "consult_nutritionist"]},
  {"topic": "hydration_and_electrolytes",
   "claim": "체중의 1~2% 수분 손실만으로도 운동 능력과 회복 속도가 떨어질 수 있어요. 더운 환경이나 장시간 운동 후에는 전해질 보충이 도움이 됩니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["resting_hr_bpm", "respiration_rate"],
   "recommended_response": ["review_hydration", "review_electrolyte_intake"]},
  {"topic": "hydration_and_electrolytes",
   "claim": "운동 중 다량 발한 시 물만 섭취하면 나트륨이 더 묽어질 수 있어요. 1시간 이상 운동에는 나트륨 포함 음료 또는 식사가 권장됩니다.",
   "evidence_level": "moderate", "source_type": "clinical_guideline",
   "supplement_note": "심혈관 질환·고혈압·신장질환이 있으면 나트륨 보충 전 의료진 상담 필요.",
   "related_metrics": ["resting_hr_bpm"],
   "recommended_response": ["review_electrolyte_intake", "consult_clinician_if_condition"]},
  {"topic": "magnesium_and_sleep",
   "claim": "마그네슘은 GABA 신호와 멜라토닌 합성에 관여하며, 일부 RCT에서 200~400 mg/일에서 수면 질 점수 개선이 관찰되었어요. 효과는 개인차가 큽니다.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": "신부전·중증 신장질환 또는 이뇨제 복용 시 약사·의사 상담이 필요합니다.",
   "related_metrics": ["sleep_hours", "deep_sleep_hours"],
   "recommended_response": ["consult_pharmacist", "review_kidney_health"]},
  {"topic": "magnesium_and_sleep",
   "claim": "마그네슘 글리시네이트, 시트레이트, 트레오네이트 등 흡수율과 수면 효과가 다른 형태가 있습니다. 산화마그네슘은 흡수율이 낮은 편이에요.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": "복용 형태에 따라 위장 부작용 빈도가 다릅니다.",
   "related_metrics": ["sleep_hours", "deep_sleep_hours"],
   "recommended_response": ["consult_pharmacist"]},
  {"topic": "magnesium_and_sleep",
   "claim": "영양제 섭취 전 식이로 마그네슘이 충분한지 점검해 보세요. 견과류·녹색 채소·통곡물에 풍부합니다.",
   "evidence_level": "consensus_guideline", "source_type": "regulatory_authority",
   "supplement_note": null,
   "related_metrics": ["sleep_hours"],
   "recommended_response": ["review_diet", "consult_nutritionist"]},
  {"topic": "iron_and_endurance",
   "claim": "낮은 페리틴(저장 철)은 만성 피로·운동 능력 저하와 연관됩니다. 검사 없이 임의 보충은 권장되지 않습니다.",
   "evidence_level": "moderate", "source_type": "clinical_guideline",
   "supplement_note": "유전성 혈색소증·간 질환 시 철 과잉 위험. 반드시 혈액 검사 후 의료진 처방 권장.",
   "related_metrics": ["resting_hr_bpm", "training_load_7d"],
   "recommended_response": ["consult_clinician", "request_ferritin_test"]},
  {"topic": "iron_and_endurance",
   "claim": "여성 운동인은 월경주기에 따라 철 손실이 누적될 수 있어 정기 페리틴 측정이 권장됩니다.",
   "evidence_level": "moderate", "source_type": "clinical_guideline",
   "supplement_note": null,
   "related_metrics": ["training_load_7d"],
   "recommended_response": ["consult_clinician", "request_ferritin_test"]},
  {"topic": "iron_and_endurance",
   "claim": "철 영양제는 칼슘·차·커피와 함께 복용 시 흡수가 감소합니다. 공복 또는 비타민 C와 함께 복용이 흡수에 유리합니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": "위장 자극 시 식후 복용 또는 다른 제형 검토.",
   "related_metrics": [],
   "recommended_response": ["review_supplement_timing", "consult_pharmacist"]},
  {"topic": "alcohol_and_hrv",
   "claim": "취침 전 알코올 섭취는 그날 밤 HRV를 크게 낮추는 것으로 보고됩니다. 효과는 보통 1~2일 안에 회복됩니다.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["review_alcohol"]},
  {"topic": "alcohol_and_hrv",
   "claim": "주 4잔 이상 음주가 지속되면 HRV 평균이 만성적으로 낮아질 수 있다는 관찰 연구가 있어요.",
   "evidence_level": "low", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["review_alcohol", "consult_clinician_if_dependent"]},
  {"topic": "alcohol_and_sleep",
   "claim": "알코올은 수면 후반의 REM과 deep sleep을 줄여 총 수면 시간이 같아도 회복 질이 떨어집니다.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["sleep_hours", "deep_sleep_hours", "rem_sleep_hours"],
   "recommended_response": ["review_alcohol"]},
  {"topic": "alcohol_and_sleep",
   "claim": "취침 3시간 전 음주를 마무리하면 수면 후반 REM 억제가 줄어든다는 임상 보고가 있어요.",
   "evidence_level": "low", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["sleep_hours"],
   "recommended_response": ["review_alcohol_timing"]},
  {"topic": "stress_and_hrv",
   "claim": "장기 스트레스는 교감신경 활동을 높여 HRV 평균을 낮출 수 있어요. 짧은 호흡 명상이나 야외 활동도 단기 회복에 도움이 됩니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["practice_breathing", "increase_recovery_days"]},
  {"topic": "stress_and_hrv",
   "claim": "HRV 바이오피드백은 일부 RCT에서 스트레스 관련 증상 개선과 연관되었습니다. 효과는 개인차가 크며 단기 효과가 주를 이룹니다.",
   "evidence_level": "moderate", "source_type": "peer_reviewed_paper",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["practice_breathing", "consider_hrv_biofeedback"]},
  {"topic": "omega_3_and_recovery",
   "claim": "오메가-3는 운동 후 염증 표지자 감소와 연관되며, 일부 연구에서 회복 관련 지표 개선이 보고됩니다. 효과 크기는 작습니다.",
   "evidence_level": "low", "source_type": "peer_reviewed_paper",
   "supplement_note": "항응고제 복용·수술 예정 시 약사·의사 상담 필요.",
   "related_metrics": ["hrv_sdnn_ms"],
   "recommended_response": ["consult_pharmacist"]},
  {"topic": "vitamin_d_and_recovery",
   "claim": "비타민 D 결핍은 면역과 근골격계 회복에 영향을 줄 수 있어요. 임의 고용량 보충 전 25(OH)D 검사가 권장됩니다.",
   "evidence_level": "moderate", "source_type": "clinical_guideline",
   "supplement_note": "고칼슘혈증·신장 질환 시 임의 보충 금지.",
   "related_metrics": [],
   "recommended_response": ["request_vitamin_d_test", "consult_clinician"]}
]
$seeds$;
    seed JSONB;
BEGIN
    FOR seed IN SELECT * FROM jsonb_array_elements(seeds)
    LOOP
        INSERT INTO public.evidence_cards (
            topic, related_metrics, claim, recommended_response,
            supplement_note, evidence_level, source_type, source_references,
            review_status, version
        )
        SELECT
            seed->>'topic',
            COALESCE(seed->'related_metrics', '[]'::jsonb),
            seed->>'claim',
            COALESCE(seed->'recommended_response', '[]'::jsonb),
            seed->>'supplement_note',
            seed->>'evidence_level',
            seed->>'source_type',
            -- Pharmacist must attach real citations during review.
            -- We mark the placeholder explicitly so it can be flagged before promotion.
            jsonb_build_array(jsonb_build_object(
                'label', 'REVIEW_REQUIRED — pharmacist to attach citation',
                'url', '',
                'accessed_at', NULL
            )),
            'draft',
            1
        WHERE NOT EXISTS (
            SELECT 1 FROM public.evidence_cards
            WHERE topic = seed->>'topic'
              AND claim = seed->>'claim'
        );
    END LOOP;
END $$;

-- Sanity log (visible in `supabase migration up` output).
DO $$
DECLARE
    n_drafts INTEGER;
BEGIN
    SELECT COUNT(*) INTO n_drafts FROM public.evidence_cards WHERE review_status = 'draft';
    RAISE NOTICE 'evidence_cards review queue now has % draft rows pending pharmacist review.', n_drafts;
END $$;
