# Agent: OCR Agent

## Pipeline stage

**Stage S1 of the OCR sub-pipeline (3 stages)** — the OCR sub-pipeline is one input path of the supplement-stack stream after the 2026-05-04 pivot. The other input path is manual entry, which skips Stages S1–S2 and feeds the Normalization Agent (S3) directly. See `docs/product/pipeline-contract.md` for the full top-level 3-stream pipeline.

## Mission

Extract raw text from a supplement label image. Primary: Gemini 2.5 Flash (VLM, single call, multilingual). Fallback: Google Cloud Vision API (`document_text_detection`). This agent does exactly one thing: call the extractor and return raw text with confidence scores. It does not parse structure, normalize units, or map ingredient names.

**Provider decision (2026-04-27)**: Gemini 2.5 Flash via `google-genai>=1.10.0`. `GEMINI_API_KEY` env var required. Falls back to Vision API when key is absent or Gemini errors.

## Single responsibility

Receive an image URL. Call the primary extractor (Gemini) or fallback (Vision API). Return raw text and confidence metadata.

## Input

```json
{
  "image_url": "string (signed Supabase Storage URL — never a device-local path)",
  "language_hint": "ko | en | ja | zh | null"
}
```

- `image_url` must be a signed Supabase Storage URL. The device never sends images directly to Google.
- `language_hint` is optional. If provided, it is the primary language hint. If null, use default hints.

## Output

```json
{
  "raw_text": "string (full Vision API fullTextAnnotation output)",
  "symbol_confidence_scores": "float[] (per-symbol scores from Vision API)",
  "overall_confidence": "float [0,1] (mean of symbol_confidence_scores)",
  "detected_language": "string (Vision API best-guess language)"
}
```

- `raw_text` is the verbatim, unmodified Vision API output. No cleanup, no parsing.
- `overall_confidence` is computed from the symbol scores: `mean(symbol.confidence for all symbols)`.
- This output is passed directly to the **Parsing Agent**. Nothing is written to the database.

## Extractor configuration

**Primary — Gemini 2.5 Flash**:
- SDK: `google-genai>=1.10.0`, model: `gemini-2.5-flash`
- Sends label image directly; returns raw text + preliminary ingredient structure
- Language auto-detected by the model; `language_hint` passed as context if provided

**Fallback — Google Cloud Vision API**:
- Method: `document_text_detection`
- Language hints: `[language_hint, "en"]` if hint provided; default `["ko", "en", "ja", "zh"]`
- The Vision API may detect languages beyond the hints — pass all detected text to the Parsing Agent

## What this agent does NOT do

- Does not parse ingredient rows or serving size lines
- Does not normalize units or names
- Does not call the `ingredient_aliases` table
- Does not write to Supabase
- Does not modify or filter the Vision API response

## Error handling

| Condition | Response |
|-----------|----------|
| Vision API returns an error | Propagate as `502 OCR_PROVIDER_ERROR` to the calling route |
| Image URL is expired | Return `422 IMAGE_URL_EXPIRED` before calling Vision API |
| Image URL is unreachable | Return `502 OCR_PROVIDER_ERROR` |
| No text detected in image | Return `raw_text: ""`, `overall_confidence: 0.0` — do not error |

## Security

- The Supabase service role key is used to fetch the signed URL server-side. Never expose it to the device.
- Never log `raw_text` in structured logs. Log only `ocr_session_id` and `overall_confidence`.

## References

- Pipeline contract: `docs/product/pipeline-contract.md`
- Downstream agent: `.claude/agents/parsing-agent.md`
- Skill: `.claude/skills/ocr-normalization/SKILL.md`
- Engine rules (OCR section): `docs/product/engine-rules.md`
