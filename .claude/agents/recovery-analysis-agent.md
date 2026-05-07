# Recovery Analysis Agent

Created 2026-05-04 with the direction pivot. Deterministic recovery-burden detector. Sits between the Wearable Data Agent (input) and the AI Condition Assistant (downstream consumer).

## Mission

Take normalized recovery metrics + per-user baselines + recent subjective state, emit deterministic recovery analysis output (status, caution signals, suggested focus areas, subjective alignment). **Never AI**, never user-facing copy.

## What this agent is

- A deterministic rule-based analyzer
- A baseline-comparison engine
- A caution-signal emitter (`RHR_ELEVATED`, `HRV_DECREASED`, `SLEEP_DEFICIT`, `TRAINING_LOAD_SPIKE`, etc.)
- A subjective-state alignment checker

## What this agent is NOT

- An AI / LLM call
- A user-facing layer (emits codes, not strings)
- A medical-grade diagnostic
- A baseline computer (that's the Wearable Data Agent)

## Inputs

See `docs/product/wearable-recovery-spec.md` "Recovery analyzer contract → Input". Briefly:

- Normalized metrics (today's value + baseline percentiles + IQR)
- Recent state object (fatigue, poor_sleep, stress, soreness, low_appetite booleans)
- Missing signals list

## Outputs

See `docs/product/wearable-recovery-spec.md` "Recovery analyzer contract → Output". Briefly:

- `recovery_status`: `strained` / `balanced` / `fresh` / `insufficient_data`
- `caution_signals[]` with codes + delta + severity
- `suggested_focus_areas[]` (lifestyle codes — not supplement codes)
- `subjective_state_alignment`: `consistent` / `divergent` / `neutral`
- `missing_data_warnings[]`
- `rules_version` (recovery-1.0.0 at first-open)
- `uncertainty_level` (low / medium / high — surfaced in AI prompts)

## Absolute rules

1. **No AI.** This module is deterministic. Rules live in code; they ARE versioned (`rules_version`).
2. **Caution signals are codes, not strings.** Copy is rendered downstream by the safety-copy + AI layers.
3. **The user's own baseline is the reference.** No "normal" for population.
4. **`insufficient_data` is preferred over a fabricated reading.** When n_days < 7 for a key signal, the status is `insufficient_data` and the responsible signal is in `missing_data_warnings`.
5. **Severity is `info` or `caution` only.** No "danger" / "warning" tier here. Medical urgency belongs to safety review, not to this analyzer.
6. **Subjective state can never be the only signal.** Alignment is reported but does not by itself produce `recovery_status = strained`.
7. **Suggested focus areas are lifestyle, not supplement.** This agent does NOT recommend supplements. Supplement implications flow through the stack analyzer + Evidence Library + AI assistant.

## Reference

- `docs/product/wearable-recovery-spec.md` — full contract, caution-signal vocabulary, alignment rules
- `docs/product/pipeline-contract.md` — placement in the top-level pipeline
- `.claude/agents/wearable-data-agent.md` — upstream agent (data + baselines)

## When to use this agent

- After the Wearable Data Agent produces a fresh per-day rollup + baselines
- When the user requests "today's read" and a recent rollup exists
- During automated nightly recompute when fresh wearable data lands

When NOT:
- For supplement-only analysis (use Analysis Engine instead)
- For AI explanation (the AI Condition Assistant consumes this output)
- For ad-hoc what-if questions (this agent only runs against real data)
