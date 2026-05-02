"""
Launch matrix tests for demographic-personalized deterministic analysis.

This covers the Track 3 backend scope:
  - 5 personas across KR/JP/US/CN reference sources
  - 5 golden supplement product shapes
  - 25 persona x product expected outputs

Mobile Detox coverage is intentionally separate from this backend E2E test.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.analysis.engine import _rules_cache, classify_nutrients


FIXTURE_PATH = Path(__file__).parent / "fixtures" / "analysis_matrix.json"


def _entry(product_id: str, idx: int, item: dict) -> dict:
    return {
        "nutrient_entry_id": f"{product_id}_{idx}",
        "name": item["name"],
        "quantity": item["quantity"],
        "unit": item["unit"],
        "catalog_id": None,
    }


def _load_matrix() -> dict:
    return json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))


MATRIX = _load_matrix()
CASES = [
    (persona["id"], product["id"])
    for persona in MATRIX["personas"]
    for product in MATRIX["products"]
]


@pytest.fixture(autouse=True)
def _reset_rules_cache():
    _rules_cache.clear()
    yield


class TestLaunchAnalysisMatrix:
    def test_matrix_shape_is_5_by_5(self):
        assert len(MATRIX["personas"]) == 5
        assert len(MATRIX["products"]) == 5
        assert len(CASES) == 25

    @pytest.mark.parametrize(("persona_id", "product_id"), CASES)
    def test_persona_product_expected_output(self, persona_id: str, product_id: str):
        persona = next(p for p in MATRIX["personas"] if p["id"] == persona_id)
        product = next(p for p in MATRIX["products"] if p["id"] == product_id)
        expected = MATRIX["expectations"][persona_id][product_id]

        entries = [
            _entry(product["id"], idx, item)
            for idx, item in enumerate(product["ingredients"])
        ]

        classifications, counts, _, status, warnings, _ = classify_nutrients(
            entries,
            MATRIX["rules_version"],
            persona["profile_context"],
        )

        assert status == expected["overall_status"]
        assert {
            "reduce": counts.reduce,
            "keep": counts.keep,
            "consider_adding": counts.consider_adding,
            "unclassified": counts.unclassified,
        } == expected["summary_counts"]
        assert {c.name: c.reason_code for c in classifications} == expected["reason_codes"]
        assert sorted(w.warning_key for w in warnings) == expected["warning_keys"]

