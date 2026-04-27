"""
Tests for app/analysis/engine — rules loading + classify_nutrients.

Covers:
  1. Rules loading: file loads, nutrient count correct, _meta preserved
  2. Rules caching: second load does not re-read disk
  3. Unknown rules version raises FileNotFoundError
  4. classify_nutrients — BELOW_REFERENCE_INTAKE → consider_adding
  5. classify_nutrients — WITHIN_RANGE → keep
  6. classify_nutrients — ABOVE_UPPER_LIMIT → reduce
  7. classify_nutrients — DUPLICATE_NUTRIENT → reduce (both entries)
  8. classify_nutrients — MISSING_QUANTITY → keep with MISSING_QUANTITY code
  9. classify_nutrients — UNMATCHED_CATALOG → unclassified
  10. overall_status derivation: attention_needed, incomplete, on_track
  11. Unknown nutrient (not in rules) handled safely without raising
  12. Empty entry list → returns empty classifications, on_track
"""

from __future__ import annotations

import pytest

from app.analysis.engine import _rules_cache, classify_nutrients, load_rules

RULES_VERSION = "1.0.0"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _entry(name: str, quantity=None, unit="mg", catalog_id=None, entry_id=None) -> dict:
    return {
        "nutrient_entry_id": entry_id or f"entry_{name.lower().replace(' ', '_')}",
        "name": name,
        "quantity": quantity,
        "unit": unit,
        "catalog_id": catalog_id,
    }


# ---------------------------------------------------------------------------
# Section 1: Rules loading
# ---------------------------------------------------------------------------


class TestRulesLoading:
    def test_rules_load_successfully(self):
        rules = load_rules(RULES_VERSION)
        assert "nutrients" in rules
        assert len(rules["nutrients"]) == 8

    def test_meta_preserved(self):
        rules = load_rules(RULES_VERSION)
        assert rules["_meta"]["rules_version"] == RULES_VERSION
        assert rules["_meta"]["status"] == "provisional_bootstrap"

    def test_all_eight_nutrients_present(self):
        rules = load_rules(RULES_VERSION)
        keys = {n["canonical_key"] for n in rules["nutrients"]}
        assert keys == {
            "vitamin_d", "vitamin_c", "magnesium", "omega_3",
            "zinc", "calcium", "vitamin_b12", "iron",
        }

    def test_unknown_version_raises_file_not_found(self):
        _rules_cache.pop("99.9.9", None)
        with pytest.raises(FileNotFoundError):
            load_rules("99.9.9")

    def test_second_load_uses_cache(self, tmp_path, monkeypatch):
        """Loading the same version twice should not re-read disk."""
        import app.analysis.engine as engine_mod
        load_calls = []
        orig = engine_mod.load_rules.__wrapped__ if hasattr(engine_mod.load_rules, "__wrapped__") else None

        # Direct approach: just assert cache is populated after first load
        _rules_cache.pop(RULES_VERSION, None)
        first = load_rules(RULES_VERSION)
        assert RULES_VERSION in _rules_cache
        second = load_rules(RULES_VERSION)
        assert first is second  # same dict object from cache


# ---------------------------------------------------------------------------
# Section 2: Per-entry classification
# ---------------------------------------------------------------------------


class TestClassifyNutrients:
    def test_below_reference_intake_returns_consider_adding(self):
        # Vitamin D RDA = 600 IU; provide 200 IU
        entries = [_entry("Vitamin D", quantity=200.0, unit="IU")]
        classifications, counts, display, status = classify_nutrients(entries, RULES_VERSION)
        assert len(classifications) == 1
        assert classifications[0].reason_code == "BELOW_REFERENCE_INTAKE"
        assert classifications[0].classification == "consider_adding"
        assert counts.consider_adding == 1

    def test_within_range_returns_keep(self):
        # Vitamin C RDA=90mg, UL=2000mg; provide 500mg
        entries = [_entry("Vitamin C", quantity=500.0, unit="mg")]
        classifications, counts, display, status = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "WITHIN_RANGE"
        assert classifications[0].classification == "keep"
        assert counts.keep == 1

    def test_above_upper_limit_returns_reduce(self):
        # Zinc UL = 40mg; provide 100mg
        entries = [_entry("Zinc", quantity=100.0, unit="mg")]
        classifications, counts, display, status = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert classifications[0].classification == "reduce"
        assert counts.reduce == 1

    def test_missing_quantity_returns_keep_with_code(self):
        entries = [_entry("Magnesium", quantity=None, unit="mg")]
        classifications, counts, display, status = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "MISSING_QUANTITY"
        assert classifications[0].classification == "keep"

    def test_unmatched_nutrient_returns_unclassified(self):
        entries = [_entry("FakeNutrient9000", quantity=100.0, unit="mg")]
        classifications, counts, display, status = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "UNMATCHED_CATALOG"
        assert classifications[0].classification == "unclassified"
        assert counts.unclassified == 1

    def test_empty_entries_returns_on_track(self):
        classifications, counts, display, status = classify_nutrients([], RULES_VERSION)
        assert classifications == []
        assert status == "on_track"
        assert counts.reduce == 0


# ---------------------------------------------------------------------------
# Section 3: Duplicate detection
# ---------------------------------------------------------------------------


class TestDuplicateDetection:
    def test_duplicate_group_triggers_reduce_on_both(self):
        # Two Vitamin D entries → both → DUPLICATE_NUTRIENT
        entries = [
            _entry("Vitamin D", quantity=1000.0, unit="IU", entry_id="e1"),
            _entry("Vitamin D3", quantity=2000.0, unit="IU", entry_id="e2"),  # alias
        ]
        classifications, counts, display, status = classify_nutrients(entries, RULES_VERSION)
        codes = {c.reason_code for c in classifications}
        assert "DUPLICATE_NUTRIENT" in codes
        assert counts.reduce == 2

    def test_single_entry_not_flagged_as_duplicate(self):
        entries = [_entry("Vitamin D", quantity=600.0, unit="IU")]
        classifications, counts, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code != "DUPLICATE_NUTRIENT"


# ---------------------------------------------------------------------------
# Section 4: overall_status derivation
# ---------------------------------------------------------------------------


class TestOverallStatus:
    def test_reduce_yields_attention_needed(self):
        entries = [_entry("Zinc", quantity=200.0, unit="mg")]  # above UL
        _, _, _, status = classify_nutrients(entries, RULES_VERSION)
        assert status == "attention_needed"

    def test_unclassified_only_yields_incomplete(self):
        entries = [_entry("FakeNutrient", quantity=100.0)]
        _, _, _, status = classify_nutrients(entries, RULES_VERSION)
        assert status == "incomplete"

    def test_keep_only_yields_on_track(self):
        entries = [_entry("Vitamin C", quantity=500.0, unit="mg")]
        _, _, _, status = classify_nutrients(entries, RULES_VERSION)
        assert status == "on_track"

    def test_reduce_takes_priority_over_unclassified(self):
        entries = [
            _entry("Zinc", quantity=200.0, unit="mg"),   # reduce
            _entry("Unknown", quantity=100.0, unit="mg"), # unclassified
        ]
        _, _, _, status = classify_nutrients(entries, RULES_VERSION)
        assert status == "attention_needed"


# ---------------------------------------------------------------------------
# Section 5: Alias matching
# ---------------------------------------------------------------------------


class TestAliasMatching:
    def test_vitamin_d3_matches_vitamin_d_rule(self):
        entries = [_entry("Vitamin D3", quantity=600.0, unit="IU")]
        classifications, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].classification == "keep"
        assert classifications[0].reason_code == "WITHIN_RANGE"

    def test_ascorbic_acid_matches_vitamin_c_rule(self):
        entries = [_entry("Ascorbic Acid", quantity=500.0, unit="mg")]
        classifications, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].classification == "keep"

    def test_fish_oil_matches_omega_3_rule(self):
        entries = [_entry("Fish Oil", quantity=1000.0, unit="mg")]
        classifications, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code != "UNMATCHED_CATALOG"
