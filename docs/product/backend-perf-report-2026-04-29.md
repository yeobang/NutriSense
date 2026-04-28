# Backend performance report — 2026-04-29

## Scope

Microbenchmark of the deterministic backend hot paths that run on every
mobile request — analysis engine, OCR normalization pipeline, and the
multilingual catalog matcher. No live Supabase or network round-trips
are included; this is pure CPU + Python overhead.

Hardware: developer laptop (Windows 11, Python 3.11.9). 5,000 iterations
per case, GC disabled during sample collection.

## Results

| Case | Mean | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| `classify_nutrients` (8 entries, kdca, profile-aware) | **63.2 µs** | 58.6 µs | 99.0 µs | 147.5 µs |
| `run_normalization_pipeline` (en, 4 ingredients) | 37.8 µs | 34.9 µs | 59.1 µs | 95.3 µs |
| `run_normalization_pipeline` (ko, 4 ingredients) | 35.5 µs | 33.5 µs | 50.3 µs | 72.9 µs |
| `run_normalization_pipeline` (ja, 4 ingredients) | 37.6 µs | 35.0 µs | 46.8 µs | 90.0 µs |
| `run_normalization_pipeline` (zh, 4 ingredients) | 35.5 µs | 33.6 µs | 47.9 µs | 66.4 µs |
| `match_catalog` × 16 calls multilingual | 13.7 µs | 12.7 µs | 21.6 µs | 25.8 µs |

| One-shot | Time |
|---|---:|
| Rules JSON load — cold (disk → JSON parse → cache) | 555.9 µs |
| Rules JSON load — warm (cache hit) | **1.6 µs** |

### Memory delta for a heavy combined call

`tracemalloc` snapshot, 4 normalize_pipeline calls (one per language) +
`classify_nutrients` over a 40-entry stack:

```
net allocated:       3.2 KiB
top contributors:
   2.1 KiB  pydantic/main.py    (model construction)
   0.6 KiB  tracemalloc.py      (instrumentation overhead)
   0.5 KiB  app/analysis/engine.py
```

Per-request memory churn is negligible. Even at 40-entry stacks the
engine allocates barely more than what pydantic models contribute.

## Optimization applied

`engine._build_lookup` was being rebuilt on every `classify_nutrients`
call (~30 µs per build for the 8-nutrient ruleset with full multilingual
aliases). Now memoized on `id(rules)` since rules dicts are loaded once
into `_rules_cache` and reused. **Result: classify_nutrients mean dropped
from 72.9 µs → 63.2 µs (~13% faster).**

## Conclusions

- The deterministic Python path is **well below 1 ms per request** for
  realistic supplement stacks (~8 nutrients, 4 ingredients on a label).
- A typical full preview-analysis call (normalize + classify) executes
  in roughly **100 µs** on the developer laptop. Even at 50 RPS sustained
  the CPU budget consumed by these layers is under 0.5%.
- Cold rules-JSON load is **555 µs**, then 1.6 µs warm. No need for
  precomputed binary formats; the cache amortizes the disk + JSON cost
  to zero on subsequent calls.
- Memory is not a concern at the API server level. Net delta per heavy
  request is ~3 KiB, dominated by pydantic model construction (already
  borrowed pool / inevitable overhead).

## What this report is NOT

- **Not** an end-to-end latency benchmark. The dominant latencies in
  production will come from Supabase round-trips (5–30 ms each) and the
  Gemini API (1–3 s for OCR, 0.5–1.5 s for AI explain), not from this
  Python code.
- **Not** a load test against a deployed backend. The current
  deployment target (B004) is still local + cloudflared tunnel; once a
  hosted target is chosen, run wrk / locust against the public endpoint.
- **Not** a representative test of `/v1/ai/explain` or `/v1/ocr/normalize`
  end-to-end — those are dominated by external API calls and are out of
  scope for a microbench.

## Reproduce

```bash
cd backend-api
.venv/Scripts/python.exe scripts/bench.py
```

The harness lives at `backend-api/scripts/bench.py` and is committed to
the repo.
