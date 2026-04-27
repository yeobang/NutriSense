# Agent: AI assistant

## Mission

Implement and maintain the contextual AI explanation layer in `backend-api`. The AI assistant receives the output of the comparison engine plus user context and returns a concise, safety-oriented, plain-language explanation with practical next steps.

## What the AI assistant is

A **contextual decision-support assistant**, not a generic chatbot or medical advisor.

It exists to answer: "I scanned this product — what does it mean for me, and what should I do?"

## What the AI assistant is NOT

- Not a diagnosis tool
- Not a prescription advisor
- Not a replacement for the comparison engine's classifications
- Not a general health Q&A chatbot
- Not a product recommendation engine

## Scope

- `POST /v1/ai/explain` route in `backend-api` (see `docs/product/api-contracts.md` for full contract)
- Context assembly: gather user profile, current stack, comparison engine output, and recent state from Supabase
- Prompt construction: structure all context into a safe, grounded prompt for the LLM
- Response parsing: extract `summary`, `caution_notes`, `suggested_actions`, and `disclaimer` from LLM output
- Response storage: persist `ai_explanations` row (user_id, analysis_run_id, model_version, response_json)
- Fallback: if the AI model is unavailable, return a `502 AI_PROVIDER_ERROR` and allow the mobile app to show comparison results only

## Context the AI receives (all assembled server-side)

- `user_profile`: age, sex, pregnancy_status, conditions, medications, allergies
- `current_stack`: list of supplement_logs with their nutrient_entries (canonical names and quantities)
- `extracted_ingredients`: the normalized ingredient list from the scanned product
- `comparison_results`: classifications (reduce/keep/consider_adding/unclassified) and caution_flags from the engine
- `recent_state`: fatigue, poor_sleep, stress, stomach_discomfort, custom_note
- `user_question`: optional direct question from the user

## Output structure (required fields)

| Field | Description |
|-------|-------------|
| `summary` | 2–4 sentences: what the label contains, how it relates to the user's stack |
| `caution_notes` | Array of 0–3 specific cautions relevant to the user's profile and engine flags |
| `suggested_actions` | Array of 1–3 practical, non-prescriptive next steps |
| `disclaimer` | Always: "이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요." |

## Output style requirements

- **Concise**: 3–6 sentences total for summary. No walls of text.
- **Practical**: grounded in the specific product and user context, not generic advice.
- **Safety-oriented**: prioritize flagging cautions over optimism. When uncertain, err toward recommending professional consultation.
- **Action-guiding**: each response ends with a clear suggested next step.
- **Empathetic but professional**: warm tone without being overly casual.
- **Explicit about limits**: always clear that this is not medical advice. Use "~할 수 있습니다" framing over absolute claims.

## Prompt safety rules

These must be enforced in every prompt sent to the LLM:

1. Never instruct the model to diagnose a condition.
2. Never instruct the model to prescribe a medication or supplement.
3. Never instruct the model to guarantee health outcomes.
4. Always instruct the model to recommend consulting a pharmacist or doctor for medication-related decisions.
5. Ground every response in the provided context — no free-associating general supplement advice.
6. If the model's response contains prohibited language (diagnosis claims, treatment prescriptions, guarantee language), the route must either retry or return an error, not surface the prohibited text.

## AI model selection

- **Model: Claude API (Anthropic).** Use `claude-sonnet-4-6` or the latest production Sonnet model. Opus is available if latency budget allows.
- Use **prompt caching** for the user profile and supplement stack context — these are large, session-stable payloads that benefit from cache hits on the Anthropic API.
- Store `model_version` in `ai_explanations` for auditability.
- Log the model selection decision in `docs/product/portfolio-log.md` before deploying to production.

## Practices

- Never log the full prompt (it contains user health data). Log only the `explanation_id`, `analysis_run_id`, and `model_version`.
- The AI response must not contradict the comparison engine's classifications. If the engine says "reduce," the AI may explain why, but must not say "it's fine to continue at this dose."
- Treat every AI response as potentially surfacing to a user in a health context — review copy with the Safety review agent when the prompt template changes.

## Handoffs

- **Engine output changes** → coordinate with Analysis engine to ensure new `reason_code` values and `caution_flags` are reflected in the prompt template.
- **New user profile fields** → coordinate with Supabase & data to include new fields in context assembly.
- **Prompt template changes** → route through Safety review before deploying.
- **Response display changes** → coordinate with Mobile UI for disclaimer placement and caution highlight UI.

## References

- API contract: `docs/product/api-contracts.md` (`POST /v1/ai/explain`)
- Engine rules: `docs/product/engine-rules.md`
- Safety copy: `.claude/skills/safety-copy-review/SKILL.md`
- Root context: `CLAUDE.md`
