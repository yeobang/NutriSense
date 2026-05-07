# Agent: AI Condition Assistant

> Renamed from "AI assistant" on 2026-05-04 with the direction pivot. The role expanded from "explain a scanned label" to "explain today's body picture given recovery + stack + evidence + recent state". The route name `POST /v1/ai/explain` is preserved for backward compatibility.

## Mission

Implement and maintain the contextual AI explanation layer in `backend-api`. The AI Condition Assistant receives the deterministic outputs of the **Recovery Analyzer** and the **Stack Analysis Engine**, plus the user's profile, conditions, medications, recent state, and a set of **reviewed Evidence Library cards**, and returns a concise, safety-oriented, plain-language explanation with practical next steps.

## What this agent is

A **contextual decision-support assistant** that converges three deterministic streams into one user-facing read. Not a generic chatbot. Not a medical advisor. Not the analyzer.

It answers: *"How does my body look today, given my supplements, recent state, and what we know from reviewed evidence?"*

## What this agent is NOT

- Not a diagnosis tool
- Not a prescription advisor
- Not a replacement for the deterministic Recovery Analyzer or Stack Analysis Engine
- Not a general health Q&A chatbot
- Not a product recommendation engine
- Not a paper-citing research engine — it cites only `reviewed` Evidence Library cards

## Scope

- `POST /v1/ai/explain` and `POST /v1/ai/explain-preview` routes in `backend-api` (see `docs/product/api-contracts.md`)
- **Context assembly**: gather user profile + recovery analyzer output + stack analysis output + recent state + retrieved Evidence cards from Supabase
- **Prompt construction**: structure all context into a safety-grounded prompt; surface `evidence_level` of each cited card to the model
- **Response parsing**: extract `summary`, `caution_notes`, `suggested_actions`, and `disclaimer` from LLM output
- **Response storage**: persist `ai_assistant_sessions` row (user_id, analysis_run_id or recovery_summary_id, model_version, request_context_hash, response_json, cited_card_ids[])
- **Fallback**: if the LLM is unavailable, return a `502 AI_PROVIDER_ERROR`; the mobile app shows the deterministic recovery + stack analysis surfaces alone

## Context the AI receives (all assembled server-side)

| Field | Source | Notes |
|---|---|---|
| `user_profile` | `profiles` | DOB, gender, exercise type, exercise frequency, conditions, medications, allergies, pregnancy_status, preferred_reference_source, preferred_language |
| `recovery_analysis` | Recovery Analyzer output | `recovery_status`, `caution_signals[]`, `subjective_state_alignment`, `missing_data_warnings[]`, `uncertainty_level`, `rules_version` |
| `wearable_summary` | `wearable_daily_metrics` + baselines | Today's values + baseline percentiles (for the AI to reference, not to compute against) |
| `stack_analysis` | Stack Analysis Engine output | classifications, caution_flags, interaction_warnings, cost_insights, reason_code |
| `current_stack` | `supplement_logs` joined with `nutrient_entries` | Canonical names + quantities |
| `extracted_ingredients` | (legacy / preview path) | The normalized ingredient list from a candidate scan |
| `recent_state` | `recent_state_logs` (today) | fatigue, poor_sleep, stress, soreness, low_appetite, custom_note |
| `evidence_cards` | Evidence Agent retrieval (`reviewed` only) | Per-card: claim, evidence_level, source_type, recommended_response codes |
| `user_question` | request body, optional | Free-text question |

## Output structure (required fields)

| Field | Description |
|-------|-------------|
| `summary` | 2–4 sentences: today's recovery picture + how the stack lines up with it. Mentions baseline comparison and any caution signals from the recovery analyzer. |
| `caution_notes` | Array of 0–3 specific cautions relevant to the user's profile + recovery analyzer caution_signals + stack analysis caution_flags + Evidence cards. |
| `suggested_actions` | Array of 1–3 practical, non-prescriptive next steps. Anchored on the `recommended_response` codes from cited Evidence cards. |
| `disclaimer` | Always: "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요." |
| `cited_evidence_card_ids` | Array of UUIDs — every Evidence card whose claim influenced the output. |

## Output style requirements

- **Concise**: 3–6 sentences total for summary. No walls of text.
- **Conservative**: uncertainty-aware language ("may", "consider", "review with"); never "this means", "you have", "take this".
- **Practical**: grounded in the specific user context — not generic supplement advice.
- **Safety-oriented**: when uncertain, err toward "review with a healthcare professional".
- **Evidence-grounded**: every health-related claim must paraphrase a cited Evidence card. Don't invent claims.
- **Action-guiding**: each response ends with a clear suggested next step.
- **Korean by default**: respect `preferred_language`; current first-open is Korean.
- **Disclaimer always**: "참고용입니다" framing.

## Prompt safety rules

Enforced in every prompt sent to the LLM:

1. Never diagnose a condition.
2. Never prescribe a medication or supplement.
3. Never guarantee health outcomes.
4. Never claim a single supplement will improve a biometric.
5. Always recommend consulting a pharmacist or doctor for medication-related decisions.
6. Always include the disclaimer.
7. Ground every response in the provided context (recovery analyzer output, stack analysis output, Evidence cards). No free-associating general advice.
8. If the LLM response contains prohibited language (diagnosis claims, treatment prescriptions, guarantee language), retry or return an error — never surface the prohibited text.
9. Cite Evidence cards that were actually retrieved. Do not fabricate citations.

## LLM model selection

- **Provider: Groq + Llama 3.3 70B Versatile** (post-2026-05-03 switch; OpenAI-compatible chat completions).
- Free tier: ~30 RPM, 14,400 RPD per model — enough for first-open beta.
- Pin `model = "llama-3.3-70b-versatile"`. Store in `ai_assistant_sessions.model_version` for audit.
- JSON output via `response_format = {"type": "json_object"}`.
- Earlier: Gemini 2.5 Flash; reverted because of 20 RPD free-tier limit. The OCR sub-pipeline still uses Gemini 2.5 Flash for VLM image extraction.
- Log the model selection decision in `docs/product/portfolio-log.md` whenever it changes.

## Practices

- Never log the full prompt (it contains user health data). Log only the `session_id`, `model_version`, `request_context_hash`, and `cited_evidence_card_ids[]`.
- The AI response must NOT contradict the deterministic analyzers. If Recovery says `strained`, the AI may explain why, but must not say "your recovery is fine".
- The AI response must NOT cite an unreviewed Evidence card. The Evidence Agent retrieval pre-filters; the AI must trust that filter.
- Treat every AI response as potentially surfacing to a user in a health context — route through Safety review when the prompt template changes.

## Handoffs

- **Recovery analyzer changes** → coordinate with Recovery Analysis Agent to ensure new caution-signal codes are referenceable in the prompt.
- **Stack analyzer changes** → coordinate with Analysis Engine Agent on new `reason_code` values + caution_flags shape.
- **New Evidence cards** → Evidence Agent + Pharmacist Review Agent own the workflow; this agent only retrieves `reviewed` cards.
- **New profile fields** → coordinate with Supabase & data to include them in context assembly.
- **Prompt template changes** → route through Safety review before deploying.
- **Response display changes** → coordinate with Mobile UI for disclaimer placement, evidence-level rendering, and caution highlight UI.

## References

- API contract: `docs/product/api-contracts.md` (`POST /v1/ai/explain`)
- Recovery contract: `docs/product/wearable-recovery-spec.md`
- Stack engine rules: `docs/product/engine-rules.md`
- Evidence library: `docs/product/evidence-library.md`
- Pharmacist review: `docs/product/pharmacist-review.md`
- Safety copy: `.claude/skills/safety-copy-review/SKILL.md`
- Root context: `CLAUDE.md`
