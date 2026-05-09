"""
AI assistant service — POST /v1/ai/explain.

Assembles context from Supabase, builds a safety-grounded prompt, calls the
LLM, parses the JSON response, and persists to ai_explanations.

Provider: Groq + Llama 3.3 70B Versatile. OpenAI-compatible chat completions
API; we use the official `groq` Python SDK. Free tier limits as of
2026-05-03: 30 RPM and 14,400 RPD per model — far more headroom than the
Gemini 2.5 Flash free tier (~20 RPD) we used previously. We request strict
JSON output via `response_format={"type": "json_object"}` and still strip
markdown fences defensively.

OCR (gemini_extractor) still runs on Gemini 2.5 Flash — only the text
generation side switched. If `GROQ_API_KEY` is unset, the route returns
502 AI_PROVIDER_ERROR.

Safety rules enforced in the prompt (see ai-assistant.md):
  - Never diagnose, prescribe, or guarantee outcomes.
  - Always recommend professional consultation for medication decisions.
  - Ground every response in the provided context only.
  - Disclaimer is always present in the response.
"""

from __future__ import annotations

import hashlib
import json
import logging
import uuid

from supabase import Client

from app.config import settings
from app.core.errors import bad_gateway, forbidden, internal_error, not_found, unprocessable
from app.schemas.ai import (
    AIExplainPreviewRequest,
    AIExplainPreviewResponse,
    AIExplainRequest,
    AIExplainResponse,
    AIResponseBody,
    CitedEvidenceCard,
)

logger = logging.getLogger(__name__)

DISCLAIMER = "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
MODEL = "llama-3.3-70b-versatile"


def _call_llm_json(prompt: str, *, log_label: str) -> str:
    """Run a single chat-completion against Groq and return the raw JSON text.

    Centralised so both the persisted explain path and the preview path use
    the same model, response_format and error handling. Caller is responsible
    for parsing the JSON and raising the appropriate domain error on failure.
    """
    if not settings.groq_api_key:
        logger.error("GROQ_API_KEY is not set")
        raise bad_gateway("AI_PROVIDER_ERROR", "AI service is not configured")
    try:
        from groq import Groq
    except ImportError:
        logger.error("groq SDK not installed")
        raise bad_gateway("AI_PROVIDER_ERROR", "AI SDK not installed")

    client = Groq(api_key=settings.groq_api_key)
    try:
        response = client.chat.completions.create(
            model=MODEL,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.3,
            max_tokens=2048,
            response_format={"type": "json_object"},
        )
    except Exception as exc:
        logger.error("Groq API error (%s): %s", log_label, exc)
        raise bad_gateway("AI_PROVIDER_ERROR", "AI provider returned an error")

    return (response.choices[0].message.content or "").strip()

SYSTEM_PROMPT = """\
당신은 NutriSense의 AI 컨디션 비서입니다.
사용자의 웨어러블 회복 데이터, 영양제 스택 분석 결과, 검토된 근거 카드를 바탕으로 보수적이고 실용적인 설명을 제공합니다.

반드시 지켜야 할 규칙:
1. 진단하지 않는다. "당신은 ~입니다" 형태의 진단 표현 금지.
2. 의약품 또는 영양제를 처방하지 않는다. "~를 복용하세요" 형태의 처방 표현 금지.
3. 효과를 보장하지 않는다. "반드시", "확실히", "개선됩니다" 등 절대적 표현 금지.
4. 단일 영양제가 회복 지표(HRV, 안정시 심박수 등)를 향상시킨다고 단정하지 않는다.
5. 의약품 관련 결정은 항상 약사나 의사와 상담을 권고한다.
6. 제공된 컨텍스트(프로필, 회복 분석, 스택 분석, 최근 상태, 검토된 근거 카드)에만 근거한다. 일반적 영양제·의학 정보를 자유롭게 추가하지 않는다.
7. 분석 엔진의 판정(strained / balanced / fresh, reduce / keep / consider_adding)을 뒤집지 않는다. 엔진이 "strained"라고 하면 AI는 "괜찮다"고 말할 수 없다.
8. 검토되지 않은 근거를 인용하지 않는다 — 컨텍스트에 포함된 카드만 참조한다.
9. 회복 지표는 사용자 본인의 baseline과 비교해 설명한다 — 인구 평균과 비교하지 않는다.
10. 응답은 항상 한국어로 작성한다.

응답 형식 (JSON만 반환, 다른 텍스트 없이):
{
  "summary": "2~4문장. 오늘의 회복 상태(있으면), 영양제 스택과의 연관성, 최근 상태의 맥락을 묶어 설명.",
  "caution_notes": ["주의사항 1", "주의사항 2"],
  "suggested_actions": ["권장 행동 1", "권장 행동 2"]
}
"""


def _build_context_text(
    profile: dict,
    current_stack: list[dict],
    extracted_ingredients: list[dict],
    comparison_results: dict,
    recent_state: dict | None,
    user_question: str | None,
    recovery_summary: dict | None = None,
    evidence_cards: list[dict] | None = None,
) -> str:
    lines = ["=== 사용자 프로필 ==="]
    lines.append(f"연령대: {profile.get('life_stage', 'adult')}")
    lines.append(f"성별: {profile.get('gender', '미입력')}")
    lines.append(f"임신/수유 상태: {profile.get('pregnancy_status', 'not_applicable')}")
    conditions = profile.get("conditions") or []
    medications = profile.get("medications") or []
    allergies = profile.get("allergies") or []
    if conditions:
        lines.append(f"건강 상태 (자가 보고): {', '.join(conditions)}")
    if medications:
        lines.append(f"복용 중인 의약품 (자가 보고): {', '.join(medications)}")
    if allergies:
        lines.append(f"알레르기 (자가 보고): {', '.join(allergies)}")

    lines.append("\n=== 현재 영양제 스택 ===")
    if current_stack:
        for log in current_stack:
            entries = log.get("nutrient_entries", [])
            entry_str = ", ".join(
                f"{e.get('name')} {e.get('quantity', '?')}{e.get('unit', '')}"
                for e in entries
            )
            lines.append(f"- {log.get('name')}: {entry_str or '성분 정보 없음'}")
    else:
        lines.append("현재 등록된 영양제 없음")

    lines.append("\n=== 스캔한 제품 성분 ===")
    for ing in extracted_ingredients:
        qty = f"{ing.get('quantity')}{ing.get('unit')}" if ing.get("quantity") else "용량 미상"
        lines.append(f"- {ing.get('name')}: {qty}")

    lines.append("\n=== 분석 엔진 결과 ===")
    lines.append(f"전체 상태: {comparison_results.get('overall_status', '알 수 없음')}")
    classifications = comparison_results.get("classifications", [])
    for c in classifications:
        lines.append(
            f"- {c.get('name')}: {c.get('classification')} (사유: {c.get('reason_code')})"
        )
    caution_flags = comparison_results.get("caution_flags", [])
    if caution_flags:
        lines.append(f"주의 플래그: {', '.join(caution_flags)}")

    if recent_state:
        lines.append("\n=== 최근 상태 (사용자 보고) ===")
        flags = []
        if recent_state.get("fatigue"):
            flags.append("피로감")
        if recent_state.get("poor_sleep"):
            flags.append("수면 부족")
        if recent_state.get("stress"):
            flags.append("스트레스")
        if recent_state.get("stomach_discomfort"):
            flags.append("소화 불편")
        if flags:
            lines.append(f"증상: {', '.join(flags)}")
        if recent_state.get("custom_note"):
            lines.append(f"메모: {recent_state['custom_note']}")

    # ---- Recovery snapshot (post-pivot) ----
    if recovery_summary:
        lines.append("\n=== 오늘의 회복 분석 (결정론적 엔진 출력) ===")
        lines.append(f"회복 상태: {recovery_summary.get('recovery_status')}")
        lines.append(f"불확실성: {recovery_summary.get('uncertainty_level')}")
        signals = recovery_summary.get("caution_signals", []) or []
        if signals:
            lines.append("주의 신호:")
            for s in signals:
                bits = [s.get("code")]
                if s.get("delta_pct") is not None:
                    bits.append(f"{s['delta_pct']:+.1f}%")
                if s.get("delta_hours") is not None:
                    bits.append(f"{s['delta_hours']:+.1f}h")
                bits.append(f"({s.get('severity')})")
                lines.append(f"- {' '.join(bits)}")
        focus = recovery_summary.get("suggested_focus_areas", []) or []
        if focus:
            lines.append(f"권장 점검 영역(생활): {', '.join(focus)}")
        alignment = recovery_summary.get("subjective_state_alignment")
        if alignment:
            lines.append(f"주관적 상태 정합성: {alignment}")
        missing = recovery_summary.get("missing_data_warnings", []) or []
        if missing:
            lines.append(f"누락된 신호: {', '.join(missing)}")

    # ---- Evidence Library (reviewed cards only) ----
    if evidence_cards:
        lines.append("\n=== 참고할 수 있는 검토된 근거 (Evidence Library) ===")
        lines.append("이 카드들은 약사·임상영양사 검토를 거친 표현입니다. 인용은 반드시 이 안에서만 하세요.")
        for c in evidence_cards:
            level = c.get("evidence_level", "low")
            lines.append(f"- [topic={c.get('topic')}, evidence_level={level}] {c.get('claim')}")
            note = c.get("supplement_note")
            if note:
                lines.append(f"   보충 메모: {note}")

    if user_question:
        lines.append(f"\n=== 사용자 질문 ===\n{user_question}")

    return "\n".join(lines)


def _hash_context(context_text: str) -> str:
    return hashlib.sha256(context_text.encode()).hexdigest()


def _strip_markdown_fences(text: str) -> str:
    """Defensive: Gemini occasionally wraps JSON in ```json ... ``` even with
    response_mime_type set. Keep only the JSON body."""
    text = text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        text = "\n".join(l for l in lines if not l.startswith("```")).strip()
    return text


async def explain_analysis(
    request: AIExplainRequest,
    user_id: str,
    supabase: Client,
) -> AIExplainResponse:
    if not settings.groq_api_key:
        logger.error("GROQ_API_KEY is not set")
        raise bad_gateway("AI_PROVIDER_ERROR", "AI service is not configured")

    # Either analysis_run_id or recovery_summary_id (or both) must be set.
    if not request.analysis_run_id and not request.recovery_summary_id:
        raise unprocessable(
            "AI_MISSING_CONTEXT",
            "Provide either analysis_run_id or recovery_summary_id (or both).",
        )

    # ---- 1a. Fetch and validate the analysis run (when present) ----
    run = None
    analysis_result: dict = {}
    if request.analysis_run_id:
        try:
            run_resp = (
                supabase.table("analysis_runs")
                .select("id, user_id, status")
                .eq("id", request.analysis_run_id)
                .maybe_single()
                .execute()
            )
        except Exception as exc:
            logger.error("Failed to fetch analysis_run %s: %s", request.analysis_run_id, exc)
            raise internal_error("Failed to fetch analysis run")

        if run_resp is None or not run_resp.data:
            raise not_found("Analysis run")

        run = run_resp.data
        if run["user_id"] != user_id:
            raise forbidden()
        if run["status"] != "completed":
            raise unprocessable("ANALYSIS_NOT_COMPLETE", "Analysis run is not yet completed")

        # ---- 1b. Fetch analysis result ----
        try:
            result_resp = (
                supabase.table("analysis_results")
                .select("overall_status, classifications, interaction_warnings, summary_counts")
                .eq("analysis_run_id", request.analysis_run_id)
                .maybe_single()
                .execute()
            )
        except Exception as exc:
            logger.error("Failed to fetch analysis_result for run %s: %s", request.analysis_run_id, exc)
            raise internal_error("Failed to fetch analysis result")

        analysis_result = (result_resp.data if result_resp else None) or {}

    # ---- 1c. Fetch recovery summary (post-pivot path) ----
    recovery_summary: dict | None = None
    active_topics: list[str] = []
    if request.recovery_summary_id:
        try:
            rs_resp = (
                supabase.table("recovery_summaries")
                .select("*")
                .eq("id", request.recovery_summary_id)
                .maybe_single()
                .execute()
            )
        except Exception as exc:
            logger.error("Failed to fetch recovery_summary %s: %s", request.recovery_summary_id, exc)
            raise internal_error("Failed to fetch recovery summary")
        if rs_resp is None or not rs_resp.data:
            raise not_found("Recovery summary")
        rs = rs_resp.data
        if rs["user_id"] != user_id:
            raise forbidden()
        recovery_summary = rs
        # The engine pre-computes suggested_evidence_topics deterministically;
        # we just read it. Falls back to the legacy inline mapping for old
        # recovery_summaries rows persisted before recovery-1.1.0 (those rows
        # have an empty/missing suggested_evidence_topics column).
        persisted_topics = rs.get("suggested_evidence_topics") or []
        if persisted_topics:
            active_topics.extend(persisted_topics)
        else:
            # Legacy fallback — only fires for pre-1.1.0 rows. New analyzer
            # runs persist topics inline so this branch tapers away.
            from app.recovery.engine import _EVIDENCE_TOPICS_BY_CODE
            seen_topic: set[str] = set()
            for s in (rs.get("caution_signals") or []):
                for topic in _EVIDENCE_TOPICS_BY_CODE.get(s.get("code", ""), ()):
                    if topic not in seen_topic:
                        active_topics.append(topic)
                        seen_topic.add(topic)

    # ---- 3. Fetch user profile ----
    try:
        profile_resp = (
            supabase.table("profiles")
            .select(
                "life_stage, gender, pregnancy_status, conditions, medications, allergies"
            )
            .eq("id", user_id)
            .single()
            .execute()
        )
    except Exception as exc:
        logger.error("Failed to fetch profile for user %s: %s", user_id, exc)
        raise internal_error("Failed to fetch user profile")

    profile = profile_resp.data or {}

    # ---- 4. Fetch current supplement stack ----
    # supplement_logs has no `is_active` column (verified against
    # migration 20260411000001). The earlier filter silently fell through
    # the try/except and returned empty stacks for every user. Drop the
    # bogus filter; if "active vs archived" semantics are needed later,
    # add the column via migration first.
    try:
        stack_resp = (
            supabase.table("supplement_logs")
            .select("id, name, nutrient_entries(name, quantity, unit)")
            .eq("user_id", user_id)
            .execute()
        )
        current_stack = stack_resp.data or []
    except Exception as exc:
        logger.warning("Failed to fetch supplement stack for user %s: %s", user_id, exc)
        current_stack = []

    # ---- 5. Fetch scanned ingredients from OCR session linked to this run ----
    extracted_ingredients: list[dict] = []
    try:
        ocr_resp = (
            supabase.table("ocr_sessions")
            .select("normalized_result")
            .eq("analysis_run_id", request.analysis_run_id)
            .limit(1)
            .execute()
        )
        if ocr_resp.data:
            normalized = ocr_resp.data[0].get("normalized_result") or {}
            extracted_ingredients = normalized.get("ingredients", [])
    except Exception:
        pass  # non-critical — AI can still run with analysis result only

    # ---- 6. Retrieve reviewed Evidence Library cards by active topic ----
    from app.services.evidence_service import retrieve_for_context as _retrieve_evidence
    try:
        evidence_cards = _retrieve_evidence(
            active_topics=active_topics,
            active_supplement_canonical_ids=None,
            supabase=supabase,
        ) if active_topics else []
    except Exception as exc:
        logger.warning("Evidence retrieval failed; continuing without cards: %s", exc)
        evidence_cards = []

    # ---- 7. Build context and call LLM ----
    recent_state_dict = request.recent_state.model_dump() if request.recent_state else None
    context_text = _build_context_text(
        profile=profile,
        current_stack=current_stack,
        extracted_ingredients=extracted_ingredients,
        comparison_results=analysis_result,
        recent_state=recent_state_dict,
        user_question=request.user_question,
        recovery_summary=recovery_summary,
        evidence_cards=evidence_cards,
    )
    context_hash = _hash_context(context_text)

    full_prompt = f"{SYSTEM_PROMPT}\n\n{context_text}"
    raw_text = _strip_markdown_fences(
        _call_llm_json(
            full_prompt,
            log_label=f"explain run={request.analysis_run_id} recovery={request.recovery_summary_id}",
        )
    )

    # ---- 8. Parse response + collect cited cards ----
    cited = [
        CitedEvidenceCard(
            card_id=c["id"],
            card_version=c.get("version", 1),
            topic=c["topic"],
            evidence_level=c.get("evidence_level", "low"),
        )
        for c in evidence_cards
    ]
    try:
        parsed = json.loads(raw_text)
        response_body = AIResponseBody(
            summary=parsed.get("summary", ""),
            caution_notes=parsed.get("caution_notes", []),
            suggested_actions=parsed.get("suggested_actions", []),
            disclaimer=DISCLAIMER,
            model_version=MODEL,
            cited_evidence_card_ids=cited,
        )
    except (json.JSONDecodeError, KeyError) as exc:
        logger.error(
            "Failed to parse AI response: %s | raw=%s",
            exc,
            raw_text[:200],
        )
        raise internal_error("AI response parsing failed")

    # ---- 9. Persist audit + legacy storage ----
    explanation_id = str(uuid.uuid4())
    response_json = {
        "summary": response_body.summary,
        "caution_notes": response_body.caution_notes,
        "suggested_actions": response_body.suggested_actions,
        "disclaimer": response_body.disclaimer,
        "model_version": response_body.model_version,
        "cited_evidence_card_ids": [c.model_dump() for c in cited],
    }

    # New audit table (post-pivot). Required write — but non-fatal on failure.
    try:
        supabase.table("ai_assistant_sessions").insert({
            "user_id": user_id,
            "analysis_run_id": request.analysis_run_id,
            "recovery_summary_id": request.recovery_summary_id,
            "request_context_hash": context_hash,
            "model_version": MODEL,
            "response_json": response_json,
            "cited_evidence_cards": [
                {"card_id": c.card_id, "card_version": c.card_version} for c in cited
            ],
        }).execute()
    except Exception as exc:
        logger.warning("Failed to persist ai_assistant_session: %s", exc)

    # Legacy ai_explanations table — only when we have an analysis_run_id.
    if request.analysis_run_id:
        try:
            supabase.table("ai_explanations").insert({
                "id": explanation_id,
                "user_id": user_id,
                "analysis_run_id": request.analysis_run_id,
                "request_context_hash": context_hash,
                "response_json": response_json,
                "model_version": MODEL,
            }).execute()
        except Exception as exc:
            logger.warning("Failed to persist legacy ai_explanation: %s", exc)

    logger.info(
        "AI explanation: id=%s run=%s recovery=%s model=%s cited=%d",
        explanation_id,
        request.analysis_run_id,
        request.recovery_summary_id,
        MODEL,
        len(cited),
    )

    return AIExplainResponse(
        explanation_id=explanation_id,
        analysis_run_id=request.analysis_run_id,
        recovery_summary_id=request.recovery_summary_id,
        response=response_body,
    )


# ---------------------------------------------------------------------------
# Preview variant — pre-save flow on the mobile result-summary screen.
# Does NOT require an analysis_run_id and does NOT persist to ai_explanations.
# Internally reuses the analysis preview engine + the same Gemini call path.
# ---------------------------------------------------------------------------


async def explain_analysis_preview(
    request: AIExplainPreviewRequest,
    user_id: str,
    supabase: Client,
) -> AIExplainPreviewResponse:
    if not settings.groq_api_key:
        raise bad_gateway("AI_PROVIDER_ERROR", "AI service is not configured")

    # Local import keeps engine + service decoupled from the analysis_service
    # call site (no circular dependency at module load).
    from app.analysis.engine import classify_nutrients
    from app.services.analysis_service import (
        _fetch_profile_context,
        _fetch_supplement_logs,
        _gate_logs_by_product_type,
    )

    profile_context = _fetch_profile_context(supabase, user_id) or {}

    # Profile fetch (richer fields than the analysis context — for the prompt).
    try:
        profile_resp = (
            supabase.table("profiles")
            .select("life_stage, gender, pregnancy_status, conditions, medications, allergies")
            .eq("id", user_id)
            .single()
            .execute()
        )
        profile = profile_resp.data or {}
    except Exception:
        profile = {}

    # Existing supplement stack
    logs = _fetch_supplement_logs(supabase, user_id)
    supplement_entries, _ = _gate_logs_by_product_type(logs)

    # Build engine input: existing entries + candidate
    candidate_entries: list[dict] = []
    candidate_ids: list[str] = []
    for i, ci in enumerate(request.candidate_ingredients):
        eid = f"candidate_{i}"
        candidate_ids.append(eid)
        candidate_entries.append({
            "nutrient_entry_id": eid,
            "name": ci.name,
            "quantity": ci.quantity,
            "unit": ci.unit or "mg",
            "catalog_id": None,
        })

    all_entries = supplement_entries + candidate_entries

    classifications, summary_counts, _, overall_status, interaction_warnings, _ = classify_nutrients(
        all_entries,
        settings.analysis_rules_version,
        profile_context,
    )

    # Slice classifications to just the candidate so the AI focuses on the new product
    candidate_class = [
        c.model_dump() for c in classifications if c.nutrient_entry_id in candidate_ids
    ]
    analysis_result_for_prompt = {
        "overall_status": overall_status,
        "classifications": candidate_class,
        "interaction_warnings": [w.model_dump() for w in interaction_warnings],
    }

    extracted_for_prompt = [
        {"name": ci.name, "quantity": ci.quantity, "unit": ci.unit}
        for ci in request.candidate_ingredients
    ]

    # The current_stack passed to the prompt should mirror what the user sees;
    # use logs (with their nutrient_entries already joined) directly.
    recent_state_dict = request.recent_state.model_dump() if request.recent_state else None
    context_text = _build_context_text(
        profile=profile,
        current_stack=logs,
        extracted_ingredients=extracted_for_prompt,
        comparison_results=analysis_result_for_prompt,
        recent_state=recent_state_dict,
        user_question=request.user_question,
    )
    if request.product_name:
        context_text = f"=== 스캔한 제품 ===\n제품명: {request.product_name}\n\n" + context_text

    full_prompt = f"{SYSTEM_PROMPT}\n\n{context_text}"
    raw_text = _strip_markdown_fences(
        _call_llm_json(full_prompt, log_label=f"preview user={user_id}")
    )
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        logger.error("Preview AI response parse failed: %s | raw=%s", exc, raw_text[:200])
        raise internal_error("AI response parsing failed")

    response_body = AIResponseBody(
        summary=parsed.get("summary", ""),
        caution_notes=parsed.get("caution_notes", []) or [],
        suggested_actions=parsed.get("suggested_actions", []) or [],
        disclaimer=DISCLAIMER,
        model_version=MODEL,
    )

    logger.info("AI preview explanation generated for user=%s candidates=%d", user_id, len(candidate_entries))
    return AIExplainPreviewResponse(response=response_body)
