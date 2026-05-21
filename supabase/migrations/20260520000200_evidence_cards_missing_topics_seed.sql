-- =============================================================================
-- Migration: 20260520000200_evidence_cards_missing_topics_seed
-- Purpose  : Seed 15 evidence card topics from evidence-library.md that were
--            missing from the initial 30-card seed (20260510000200).
--            Covers: 7 first-open supplement/stack topics + 8 active-user
--            pattern topics defined in the evidence-library.md backlog.
-- Author   : Claude Code
-- Date     : 2026-05-20
--
-- All cards land as review_status='draft'. RLS blocks authenticated users
-- from seeing draft cards — pharmacist / nutritionist must promote to
-- 'reviewed' after vetting (gated on B014 reviewer pool).
-- source_references left empty — reviewer attaches real citations.
-- Idempotent: inserts only when no draft/reviewed card with the same
-- (topic, claim) exists.
-- =============================================================================

DO $$
DECLARE
    seeds JSONB := $seeds$
[
  {"topic": "magnesium_and_muscle_function",
   "claim": "일부 연구는 마그네슘 상태와 활동적인 개인의 근육 기능 사이의 연관성을 논하지만, 개인별 필요량은 크게 다르며 보충 결정은 의료 전문가와 상담 후 내리는 것이 적절합니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": "근육 경련 또는 회복 지연과 마그네슘 섭취 부족을 직접 연결하는 강력한 증거는 아직 제한적입니다.",
   "related_metrics": ["training_load_7d"],
   "recommended_response": ["review_with_pharmacist", "informational_only"]},

  {"topic": "creatine_and_strength_recovery",
   "claim": "크레아틴 모노하이드레이트는 근력·파워 스포츠 회복 맥락에서 가장 많이 연구된 보충제 중 하나이지만, 사용 여부는 개인의 훈련 목표와 건강 상태를 고려해 결정해야 합니다.",
   "evidence_level": "high", "source_type": "meta_analysis",
   "supplement_note": "신장 기능 이상이 있는 경우 의사와 상담 후 사용을 검토하세요.",
   "related_metrics": ["training_load_7d"],
   "recommended_response": ["review_with_pharmacist", "informational_only"]},

  {"topic": "protein_intake_and_recovery",
   "claim": "충분한 식이 단백질 섭취는 근육 단백질 합성과 관련이 있으며, 활동적인 개인에게는 하루 총 섭취량과 식사 간 분배 방식이 회복에 영향을 줄 수 있습니다.",
   "evidence_level": "high", "source_type": "consensus_guideline",
   "supplement_note": null,
   "related_metrics": ["training_load_7d", "hrv_sdnn_ms"],
   "recommended_response": ["review_sleep", "informational_only"]},

  {"topic": "multivitamin_overlap_with_single_mineral_supplements",
   "claim": "종합 비타민과 단일 미네랄 보충제(예: 철, 아연, 칼슘)를 함께 복용하면 일부 영양소에서 합산 섭취량이 상한선에 가깝거나 초과할 수 있어 의료 전문가와 스택 검토가 적절합니다.",
   "evidence_level": "consensus_guideline", "source_type": "regulatory_authority",
   "supplement_note": "지용성 비타민(A, D, E, K)과 철, 아연은 중복 섭취 시 특히 주의가 필요합니다.",
   "related_metrics": [],
   "recommended_response": ["review_stack_for_overlap", "review_stack_for_excess", "review_with_pharmacist"]},

  {"topic": "vitamin_k2_and_anticoagulant_caution",
   "claim": "비타민 K 보충(K2 포함)은 와파린 등 항응고제와 상호작용할 수 있으며, 이러한 약을 복용 중인 경우 반드시 담당 의사와 상의한 후 사용해야 합니다.",
   "evidence_level": "consensus_guideline", "source_type": "clinical_guideline",
   "supplement_note": "비타민 K2(MK-7)는 긴 반감기로 인해 항응고제 효과에 더 큰 영향을 줄 수 있다는 보고가 있습니다.",
   "related_metrics": [],
   "recommended_response": ["review_with_physician", "review_with_pharmacist"]},

  {"topic": "iron_and_calcium_absorption_competition",
   "claim": "칼슘이 풍부한 식품·유제품·칼슘 보충제는 동시에 섭취할 경우 비헴철 흡수를 감소시킬 수 있으며, 최소 2시간 간격을 두는 것이 일반적으로 권장됩니다.",
   "evidence_level": "moderate", "source_type": "clinical_guideline",
   "supplement_note": null,
   "related_metrics": [],
   "recommended_response": ["review_stack_for_overlap", "informational_only"]},

  {"topic": "pregnancy_supplement_caution_overview",
   "claim": "임신·수유 중에는 영양소 필요량과 상한치가 크게 달라지며, 일부 보충제는 금기이거나 용량 조정이 필요하므로 모든 보충제 사용을 산부인과 전문의 또는 조산사와 반드시 상의해야 합니다.",
   "evidence_level": "consensus_guideline", "source_type": "regulatory_authority",
   "supplement_note": "비타민 A(레티놀), 고용량 비타민 D, 특정 허브 제품은 임신 중 특히 주의가 필요합니다.",
   "related_metrics": [],
   "recommended_response": ["review_with_physician", "review_with_pharmacist"]},

  {"topic": "training_overload_magnesium",
   "claim": "반복적인 고훈련 부하와 HRV 저하가 동시에 나타날 때는 누적된 생리적 스트레스의 신호일 수 있으며, 일부 연구는 이 맥락에서 마그네슘의 신경근 기능 관련 역할을 논하지만 보충 효과는 개인마다 크게 다릅니다.",
   "evidence_level": "low", "source_type": "expert_summary",
   "supplement_note": "마그네슘 보충 여부와 용량은 식이 섭취를 먼저 점검한 후 의료 전문가와 상의하세요.",
   "related_metrics": ["hrv_sdnn_ms", "training_load_7d"],
   "recommended_response": ["review_training_volume", "review_sleep", "review_with_pharmacist"]},

  {"topic": "endurance_iron_low_hrv",
   "claim": "지구력 운동 선수에서 지속적인 HRV 저하는 여러 요인이 복합적으로 작용할 수 있으며, 철분 상태는 유산소 능력과 에너지에 영향을 주는 변수 중 하나이므로 에너지 저하나 성적 감소가 지속되면 클리닉 검사를 고려하세요.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": "철분 보충은 결핍이 확인된 경우에만 적절하며, 의사의 혈액 검사 없이 자가 보충은 권장되지 않습니다.",
   "related_metrics": ["hrv_sdnn_ms", "resting_hr_bpm"],
   "recommended_response": ["review_with_physician", "consider_professional_review_if_persistent"]},

  {"topic": "elevated_rhr_dehydration_electrolytes",
   "claim": "고강도 훈련 중 또는 이후 안정시 심박 상승은 수분 또는 전해질 섭취가 충분하지 않은 경우와 연관될 수 있으며, 훈련 전후 수분 섭취를 점검하는 것이 실용적인 첫 단계입니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["resting_hr_bpm", "training_load_7d"],
   "recommended_response": ["review_hydration", "informational_only"]},

  {"topic": "poor_sleep_protein_timing_active_users",
   "claim": "일부 연구는 활동적인 개인에서 취침 전 단백질 섭취와 수면 중 근육 단백질 합성의 관계를 논하지만, 이 분야는 아직 발전 중이며 개인별 반응 차이가 큽니다.",
   "evidence_level": "low", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["sleep_hours", "training_load_7d"],
   "recommended_response": ["review_sleep", "informational_only"]},

  {"topic": "consecutive_hard_days_glycogen_recovery",
   "claim": "이틀 이상 연속 고강도 훈련을 하면 근육 글리코겐이 고갈될 수 있으며, 훈련 세션 사이의 충분한 탄수화물 섭취는 잘 뒷받침된 회복 전략입니다.",
   "evidence_level": "high", "source_type": "consensus_guideline",
   "supplement_note": null,
   "related_metrics": ["training_load_7d", "hrv_sdnn_ms"],
   "recommended_response": ["review_training_volume", "informational_only"]},

  {"topic": "respiration_elevated_training_recovery",
   "claim": "훈련 후 회복 구간에서 안정시 호흡수가 평소보다 높게 지속되는 것은 회복 미완료 또는 초기 질환 징후일 수 있으며, 다른 회복 신호와 함께 모니터링하는 것이 적절합니다.",
   "evidence_level": "low", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["respiration_rate"],
   "recommended_response": ["review_training_intensity", "consider_professional_review_if_persistent"]},

  {"topic": "normal_training_load_calibration",
   "claim": "활동적인 운동자에게 고강도 훈련 다음 날의 일시적인 HRV 저하는 예상되는 생리적 반응이며 반드시 과훈련을 의미하지는 않습니다. 단일 수치보다 수일에 걸친 추세가 더 중요합니다.",
   "evidence_level": "consensus_guideline", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms", "training_load_7d"],
   "recommended_response": ["informational_only"]},

  {"topic": "subjective_fatigue_vs_objective_signals_mismatch",
   "claim": "주관적 피로 보고와 웨어러블 신호가 일치하지 않을 때, 두 신호 모두 회복 지표로서 가치가 있습니다. 인지된 피로도와 준비 상태는 생체 신호가 정상으로 보일 때도 의미 있는 정보를 줄 수 있습니다.",
   "evidence_level": "moderate", "source_type": "expert_summary",
   "supplement_note": null,
   "related_metrics": ["hrv_sdnn_ms", "resting_hr_bpm", "sleep_hours"],
   "recommended_response": ["informational_only", "consider_professional_review_if_persistent"]}
]
$seeds$;
    seed JSONB;
    n_inserted INT := 0;
    existing_count INT;
BEGIN
    FOR seed IN SELECT * FROM jsonb_array_elements(seeds)
    LOOP
        SELECT COUNT(*) INTO existing_count
        FROM public.evidence_cards
        WHERE topic = seed->>'topic'
          AND claim = seed->>'claim'
          AND review_status IN ('draft', 'reviewed');

        IF existing_count = 0 THEN
            INSERT INTO public.evidence_cards (
                topic, related_metrics, claim, recommended_response,
                supplement_note, evidence_level, source_type,
                source_references, review_status, version
            ) VALUES (
                seed->>'topic',
                COALESCE((seed->'related_metrics')::text[]::text[], '{}'),
                seed->>'claim',
                COALESCE((seed->'recommended_response')::text[]::text[], '{}'),
                seed->>'supplement_note',
                (seed->>'evidence_level')::text,
                (seed->>'source_type')::text,
                '[]'::jsonb,
                'draft',
                1
            );
            n_inserted := n_inserted + 1;
        END IF;
    END LOOP;

    RAISE NOTICE 'evidence_cards missing-topics seed: inserted % new draft cards', n_inserted;
END $$;
