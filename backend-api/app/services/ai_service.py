"""
AI assistant service — POST /v1/ai/explain.

Assembles context from Supabase, builds a safety-grounded prompt,
calls the Gemini API, parses the JSON response, and persists to
ai_explanations.

Provider: Google Gemini 2.5 Flash. Same SDK + key as the OCR extractor
(`gemini_extractor.py`), so there is no extra dependency or secret to
manage. Free tier: 1,500 requests/day for Flash. We rely on Gemini's
`response_mime_type='application/json'` mode for stable JSON output and
strip markdown fences as a defensive fallback.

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
)

logger = logging.getLogger(__name__)

DISCLAIMER = "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요."
MODEL = "gemini-2.5-flash"

SYSTEM_PROMPT = """\
당신은 NutriSense의 AI 영양제 어시스턴트입니다.
사용자가 스캔한 영양제/의약품 라벨 분석 결과를 바탕으로 안전하고 실용적인 설명을 제공합니다.

반드시 지켜야 할 규칙:
1. 진단하지 않는다. "당신은 ~입니다" 형태의 진단 표현 금지.
2. 의약품 또는 영양제를 처방하지 않는다. "~를 복용하세요" 형태의 처방 표현 금지.
3. 효과를 보장하지 않는다. "반드시", "확실히" 등 절대적 표현 금지.
4. 의약품 관련 결정은 항상 약사나 의사와 상담을 권고한다.
5. 제공된 컨텍스트(사용자 프로필, 현재 스택, 분석 결과)에만 근거한다. 일반적 영양제 정보를 자유롭게 추가하지 않는다.
6. 분석 엔진의 판정(reduce/keep/consider_adding)을 뒤집지 않는다. 엔진이 "reduce"라고 하면 AI는 "괜찮다"고 말할 수 없다.
7. 응답은 항상 한국어로 작성한다.

응답 형식 (JSON만 반환, 다른 텍스트 없이):
{
  "summary": "2~4문장. 이 제품에 무엇이 들어있는지, 현재 스택과 어떻게 연관되는지.",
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
    if not settings.gemini_api_key:
        logger.error("GEMINI_API_KEY is not set")
        raise bad_gateway("AI_PROVIDER_ERROR", "AI service is not configured")

    # ---- 1. Fetch and validate the analysis run ----
    # analysis_runs has no result_id column — the result is found via
    # analysis_results.analysis_run_id (1:1). maybe_single avoids the
    # "no rows" RPC error so a missing run returns a clean 404.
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

    # ---- 2. Fetch analysis result ----
    try:
        result_resp = (
            supabase.table("analysis_results")
            .select("overall_status, classifications, interaction_warnings, summary_counts")
            .eq("analysis_run_id", request.analysis_run_id)
            .single()
            .execute()
        )
    except Exception as exc:
        logger.error("Failed to fetch analysis_result for run %s: %s", request.analysis_run_id, exc)
        raise internal_error("Failed to fetch analysis result")

    analysis_result = result_resp.data or {}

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
    try:
        stack_resp = (
            supabase.table("supplement_logs")
            .select("id, name, nutrient_entries(name, quantity, unit)")
            .eq("user_id", user_id)
            .eq("is_active", True)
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

    # ---- 6. Build context and call Gemini ----
    recent_state_dict = request.recent_state.model_dump() if request.recent_state else None
    context_text = _build_context_text(
        profile=profile,
        current_stack=current_stack,
        extracted_ingredients=extracted_ingredients,
        comparison_results=analysis_result,
        recent_state=recent_state_dict,
        user_question=request.user_question,
    )
    context_hash = _hash_context(context_text)

    try:
        from google import genai
        from google.genai import types
    except ImportError:
        logger.error("google-genai SDK not installed")
        raise bad_gateway("AI_PROVIDER_ERROR", "AI SDK not installed")

    client = genai.Client(api_key=settings.gemini_api_key)
    full_prompt = f"{SYSTEM_PROMPT}\n\n{context_text}"

    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[types.Part.from_text(text=full_prompt)],
            config=types.GenerateContentConfig(
                temperature=0.3,
                # gemini-2.5-flash burns ~1k–1.5k internal "thinking" tokens that
                # count against this limit; 1024 left only ~28 tokens for the JSON
                # body and truncated the response, breaking parsing.
                max_output_tokens=4096,
                response_mime_type="application/json",
            ),
        )
    except Exception as exc:
        logger.error("Gemini API error for run %s: %s", request.analysis_run_id, exc)
        raise bad_gateway("AI_PROVIDER_ERROR", "AI provider returned an error")

    raw_text = response.text or ""
    raw_text = _strip_markdown_fences(raw_text)

    # ---- 7. Parse response ----
    try:
        parsed = json.loads(raw_text)
        response_body = AIResponseBody(
            summary=parsed.get("summary", ""),
            caution_notes=parsed.get("caution_notes", []),
            suggested_actions=parsed.get("suggested_actions", []),
            disclaimer=DISCLAIMER,
            model_version=MODEL,
        )
    except (json.JSONDecodeError, KeyError) as exc:
        logger.error(
            "Failed to parse AI response for run %s: %s | raw=%s",
            request.analysis_run_id,
            exc,
            raw_text[:200],
        )
        raise internal_error("AI response parsing failed")

    # ---- 8. Persist to ai_explanations ----
    explanation_id = str(uuid.uuid4())
    response_json = {
        "summary": response_body.summary,
        "caution_notes": response_body.caution_notes,
        "suggested_actions": response_body.suggested_actions,
        "disclaimer": response_body.disclaimer,
        "model_version": response_body.model_version,
    }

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
        logger.error("Failed to persist ai_explanation for run %s: %s", request.analysis_run_id, exc)
        # Non-fatal — return the response even if storage fails.

    logger.info(
        "AI explanation generated: explanation_id=%s run_id=%s model=%s",
        explanation_id,
        request.analysis_run_id,
        MODEL,
    )

    return AIExplainResponse(
        explanation_id=explanation_id,
        analysis_run_id=request.analysis_run_id,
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
    if not settings.gemini_api_key:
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

    try:
        from google import genai
        from google.genai import types
    except ImportError:
        raise bad_gateway("AI_PROVIDER_ERROR", "AI SDK not installed")

    client = genai.Client(api_key=settings.gemini_api_key)
    full_prompt = f"{SYSTEM_PROMPT}\n\n{context_text}"

    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[types.Part.from_text(text=full_prompt)],
            config=types.GenerateContentConfig(
                temperature=0.3,
                # See note in generate_explanation: 2.5-flash thinking tokens
                # eat ~1k of the budget; 1024 truncates the JSON output.
                max_output_tokens=4096,
                response_mime_type="application/json",
            ),
        )
    except Exception as exc:
        logger.error("Gemini preview error for user %s: %s", user_id, exc)
        raise bad_gateway("AI_PROVIDER_ERROR", "AI provider returned an error")

    raw_text = _strip_markdown_fences(response.text or "")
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
