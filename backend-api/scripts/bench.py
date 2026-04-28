"""Backend microbenchmark + memory profile harness.

Measures the core deterministic hot paths (no Supabase, no network):

  1. Rules JSON load (cold) — first read from disk
  2. Rules JSON load (warm) — cache hit
  3. classify_nutrients(8 entries, profile_context) × N
  4. run_normalization_pipeline on 4-language labels × N
  5. match_catalog × M (multilingual stress test)

Also captures peak memory with tracemalloc for the heaviest call (classify
+ normalize over a large stack) so we can spot regressions later.

Usage:
    python scripts/bench.py
"""
from __future__ import annotations

import gc
import json
import statistics
import sys
import time
import tracemalloc
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.analysis.engine import _rules_cache, classify_nutrients, load_rules  # noqa: E402
from app.services.normalization import match_catalog, run_normalization_pipeline  # noqa: E402

RULES_VERSION = "1.0.0"
ITERATIONS = 5_000

ENTRIES = [
    {"nutrient_entry_id": f"e{i}", "name": name, "quantity": qty, "unit": unit, "catalog_id": None}
    for i, (name, qty, unit) in enumerate([
        ("Vitamin D", 1000.0, "IU"),
        ("Vitamin C", 500.0, "mg"),
        ("Iron", 14.0, "mg"),
        ("Calcium", 800.0, "mg"),
        ("Magnesium", 320.0, "mg"),
        ("Zinc", 10.0, "mg"),
        ("Vitamin B12", 2.4, "mcg"),
        ("Omega-3", 1100.0, "mg"),
    ])
]

PROFILE = {"life_stage": "adult", "pregnancy_status": None, "reference_source": "kdca"}

LABELS = {
    "en": """Supplement Facts
Vitamin D3 1000 IU
Vitamin C 500 mg
Iron 14 mg
Calcium 800 mg""",
    "ko": """영양성분
비타민D3 1000 IU
비타민C 500 mg
철분 14 mg
칼슘 800 mg""",
    "ja": """栄養成分表示
ビタミンD3 1000 IU
ビタミンC 500 mg
鉄 14 mg
カルシウム 800 mg""",
    "zh": """营养成分表
维生素D3 1000 IU
维生素C 500 mg
铁 14 mg
钙 800 mg""",
}

ALIASES_FOR_MATCH = [
    "Vitamin D", "비타민D3", "ビタミンC", "维生素 D",
    "Iron", "철분", "鉄", "铁",
    "Calcium", "칼슘", "カルシウム", "钙",
    "Magnesium", "마그네슘", "マグネシウム", "镁",
]


def fmt(seconds: float) -> str:
    if seconds < 1e-6:
        return f"{seconds * 1e9:.1f} ns"
    if seconds < 1e-3:
        return f"{seconds * 1e6:.1f} us"
    if seconds < 1:
        return f"{seconds * 1e3:.2f} ms"
    return f"{seconds:.2f} s"


def bench_block(name: str, fn, iterations: int) -> dict:
    # Warm up
    for _ in range(min(50, iterations)):
        fn()

    times: list[float] = []
    gc.disable()
    try:
        for _ in range(iterations):
            t0 = time.perf_counter()
            fn()
            times.append(time.perf_counter() - t0)
    finally:
        gc.enable()

    times.sort()
    p50 = times[len(times) // 2]
    p95 = times[int(len(times) * 0.95)]
    p99 = times[int(len(times) * 0.99)]
    mean = statistics.fmean(times)
    return {
        "name": name,
        "iterations": iterations,
        "mean": mean,
        "p50": p50,
        "p95": p95,
        "p99": p99,
        "max": times[-1],
    }


def main() -> None:
    print(f"=== NutriSense backend microbenchmark ===")
    print(f"iterations per case: {ITERATIONS}")
    print()

    # 1. Rules load (cold)
    _rules_cache.clear()
    t0 = time.perf_counter()
    load_rules(RULES_VERSION)
    cold = time.perf_counter() - t0
    print(f"  rules_load cold: {fmt(cold)}")

    # 2. Rules load (warm)
    t0 = time.perf_counter()
    load_rules(RULES_VERSION)
    warm = time.perf_counter() - t0
    print(f"  rules_load warm: {fmt(warm)}")
    print()

    results: list[dict] = []

    results.append(bench_block(
        "classify_nutrients (8 entries, kdca)",
        lambda: classify_nutrients(ENTRIES, RULES_VERSION, PROFILE),
        ITERATIONS,
    ))

    for lang, label in LABELS.items():
        results.append(bench_block(
            f"normalize_pipeline ({lang}, 4 ingredients)",
            lambda label=label: run_normalization_pipeline(label, overall_confidence=0.92),
            ITERATIONS,
        ))

    results.append(bench_block(
        "match_catalog (16 calls × multilingual)",
        lambda: [match_catalog(name) for name in ALIASES_FOR_MATCH],
        ITERATIONS,
    ))

    print(f"{'case':<55} {'mean':>10} {'p50':>10} {'p95':>10} {'p99':>10}")
    print("-" * 100)
    for r in results:
        print(
            f"{r['name']:<55} {fmt(r['mean']):>10} {fmt(r['p50']):>10} "
            f"{fmt(r['p95']):>10} {fmt(r['p99']):>10}"
        )
    print()

    # 3. Memory profile
    print("=== peak memory (tracemalloc, single call combined) ===")
    tracemalloc.start()
    snap_before = tracemalloc.take_snapshot()
    for label in LABELS.values():
        run_normalization_pipeline(label, overall_confidence=0.92)
    classify_nutrients(ENTRIES * 5, RULES_VERSION, PROFILE)  # heavy: 40 entries
    snap_after = tracemalloc.take_snapshot()
    diff = snap_after.compare_to(snap_before, "filename")
    diff = sorted(diff, key=lambda s: s.size_diff, reverse=True)
    total = sum(s.size_diff for s in diff if s.size_diff > 0)
    print(f"  net allocated (positive deltas): {total / 1024:.1f} KiB")
    print("  top 5 source files by size delta:")
    for s in diff[:5]:
        print(f"    {s.size_diff / 1024:>7.1f} KiB  {s.traceback}")
    tracemalloc.stop()


if __name__ == "__main__":
    main()
