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
  11. Alias matching across the 20 nutrient rules
  12. Empty entry list → returns empty classifications, on_track
  13. Profile context: per_life_stage thresholds (adult / pregnant / senior / child)
  14. Interaction warnings emitted when paired nutrients co-occur
  15. Cost insights for duplicate groups
"""

from __future__ import annotations

import pytest

from app.analysis.engine import _resolve_threshold, _rules_cache, classify_nutrients, load_rules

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
        assert len(rules["nutrients"]) == 20

    def test_meta_preserved(self):
        rules = load_rules(RULES_VERSION)
        assert rules["_meta"]["rules_version"] == RULES_VERSION
        assert rules["_meta"]["status"] == "provisional_bootstrap"

    def test_all_twenty_nutrients_present(self):
        rules = load_rules(RULES_VERSION)
        keys = {n["canonical_key"] for n in rules["nutrients"]}
        assert keys == {
            "vitamin_a", "vitamin_b1", "vitamin_b2", "vitamin_b3", "vitamin_b6",
            "folate", "biotin", "iodine", "selenium", "copper", "vitamin_e",
            "vitamin_k2", "vitamin_d", "vitamin_c", "magnesium", "omega_3",
            "zinc", "calcium", "vitamin_b12", "iron",
        }

    @pytest.mark.parametrize("source", ["kdca", "nih", "cns", "mhlw"])
    def test_new_track_2_nutrients_present_in_all_sources(self, source):
        rules = load_rules(RULES_VERSION, source=source)
        by_key = {n["canonical_key"]: n for n in rules["nutrients"]}
        expected_units = {
            "vitamin_a": "mcg",
            "vitamin_b1": "mg",
            "vitamin_b2": "mg",
            "vitamin_b3": "mg",
            "vitamin_b6": "mg",
            "folate": "mcg",
            "biotin": "mcg",
            "iodine": "mcg",
            "selenium": "mcg",
            "copper": "mcg",
            "vitamin_e": "mg",
            "vitamin_k2": "mcg",
        }
        for key, unit in expected_units.items():
            assert by_key[key]["unit"] == unit
            assert by_key[key]["reference_intake"]["per_life_stage"]["adult"] is not None

    def test_per_life_stage_blocks_present(self):
        """Every nutrient must define per_life_stage for both reference_intake and upper_limit."""
        rules = load_rules(RULES_VERSION)
        required_stages = {"child", "teen", "adult", "senior", "pregnant", "lactating"}
        for n in rules["nutrients"]:
            ref_stages = set((n["reference_intake"].get("per_life_stage") or {}).keys())
            ul_stages = set((n["upper_limit"].get("per_life_stage") or {}).keys())
            assert required_stages.issubset(ref_stages), f"{n['canonical_key']} missing ref stages"
            assert required_stages.issubset(ul_stages), f"{n['canonical_key']} missing UL stages"

    def test_unknown_version_raises_file_not_found(self):
        _rules_cache.pop("99.9.9", None)
        with pytest.raises(FileNotFoundError):
            load_rules("99.9.9")

    def test_second_load_uses_cache(self):
        """Loading the same (version, source) twice returns the same cached dict."""
        cache_key = (RULES_VERSION, "kdca")
        _rules_cache.pop(cache_key, None)
        first = load_rules(RULES_VERSION)
        assert cache_key in _rules_cache
        second = load_rules(RULES_VERSION)
        assert first is second  # same dict object from cache


# ---------------------------------------------------------------------------
# Section 2: Per-entry classification (default profile = adult)
# ---------------------------------------------------------------------------


class TestClassifyNutrients:
    def test_below_reference_intake_returns_consider_adding(self):
        # Vitamin D adult RDA = 600 IU; provide 200 IU
        entries = [_entry("Vitamin D", quantity=200.0, unit="IU")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert len(classifications) == 1
        assert classifications[0].reason_code == "BELOW_REFERENCE_INTAKE"
        assert classifications[0].classification == "consider_adding"
        assert counts.consider_adding == 1

    def test_within_range_returns_keep(self):
        # Vitamin C adult RDA=100mg, UL=2000mg; provide 500mg
        entries = [_entry("Vitamin C", quantity=500.0, unit="mg")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "WITHIN_RANGE"
        assert classifications[0].classification == "keep"
        assert counts.keep == 1

    def test_above_upper_limit_returns_reduce(self):
        # Zinc adult UL = 35mg; provide 100mg
        entries = [_entry("Zinc", quantity=100.0, unit="mg")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert classifications[0].classification == "reduce"
        assert counts.reduce == 1

    def test_missing_quantity_returns_keep_with_code(self):
        entries = [_entry("Magnesium", quantity=None, unit="mg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "MISSING_QUANTITY"
        assert classifications[0].classification == "keep"

    def test_unmatched_nutrient_returns_unclassified(self):
        entries = [_entry("FakeNutrient9000", quantity=100.0, unit="mg")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "UNMATCHED_CATALOG"
        assert classifications[0].classification == "unclassified"
        assert counts.unclassified == 1

    def test_b12_no_upper_limit_keeps_high_quantity(self):
        # B12 has no established UL; even huge intake should stay 'keep'
        entries = [_entry("Vitamin B12", quantity=5000.0, unit="mcg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].classification == "keep"
        assert classifications[0].reason_code == "WITHIN_RANGE"

    def test_vitamin_a_above_upper_limit_returns_reduce(self):
        # Vitamin A is evaluated in mcg RAE-equivalent input; adult KDCA UL = 3000 mcg.
        entries = [_entry("Vitamin A", quantity=3500.0, unit="mcg")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert classifications[0].classification == "reduce"
        assert counts.reduce == 1

    def test_niacin_above_upper_limit_returns_reduce(self):
        entries = [_entry("Niacin", quantity=60.0, unit="mg")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert classifications[0].classification == "reduce"
        assert counts.reduce == 1

    def test_biotin_no_upper_limit_keeps_high_quantity(self):
        entries = [_entry("Biotin", quantity=5000.0, unit="mcg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].classification == "keep"
        assert classifications[0].reason_code == "WITHIN_RANGE"

    def test_iodine_above_upper_limit_returns_reduce(self):
        entries = [_entry("Iodine", quantity=3000.0, unit="mcg")]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert classifications[0].classification == "reduce"
        assert counts.reduce == 1

    def test_empty_entries_returns_on_track(self):
        classifications, counts, _, status, _, _ = classify_nutrients([], RULES_VERSION)
        assert classifications == []
        assert status == "on_track"
        assert counts.reduce == 0


# ---------------------------------------------------------------------------
# Section 3: Duplicate detection
# ---------------------------------------------------------------------------


class TestDuplicateDetection:
    def test_duplicate_group_triggers_reduce_on_both(self):
        # Two Vitamin D entries (canonical + alias) → both → DUPLICATE_NUTRIENT
        entries = [
            _entry("Vitamin D", quantity=600.0, unit="IU", entry_id="e1"),
            _entry("Vitamin D3", quantity=600.0, unit="IU", entry_id="e2"),
        ]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        codes = {c.reason_code for c in classifications}
        assert "DUPLICATE_NUTRIENT" in codes
        assert counts.reduce == 2

    def test_single_entry_not_flagged_as_duplicate(self):
        entries = [_entry("Vitamin D", quantity=600.0, unit="IU")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code != "DUPLICATE_NUTRIENT"


# ---------------------------------------------------------------------------
# Section 4: overall_status derivation
# ---------------------------------------------------------------------------


class TestOverallStatus:
    def test_reduce_yields_attention_needed(self):
        entries = [_entry("Zinc", quantity=200.0, unit="mg")]  # above UL
        _, _, _, status, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert status == "attention_needed"

    def test_unclassified_only_yields_incomplete(self):
        entries = [_entry("FakeNutrient", quantity=100.0)]
        _, _, _, status, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert status == "incomplete"

    def test_keep_only_yields_on_track(self):
        entries = [_entry("Vitamin C", quantity=500.0, unit="mg")]
        _, _, _, status, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert status == "on_track"

    def test_reduce_takes_priority_over_unclassified(self):
        entries = [
            _entry("Zinc", quantity=200.0, unit="mg"),    # reduce
            _entry("Unknown", quantity=100.0, unit="mg"),  # unclassified
        ]
        _, _, _, status, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert status == "attention_needed"


# ---------------------------------------------------------------------------
# Section 5: Alias matching
# ---------------------------------------------------------------------------


class TestAliasMatching:
    def test_vitamin_d3_matches_vitamin_d_rule(self):
        entries = [_entry("Vitamin D3", quantity=600.0, unit="IU")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].classification == "keep"
        assert classifications[0].reason_code == "WITHIN_RANGE"

    def test_ascorbic_acid_matches_vitamin_c_rule(self):
        entries = [_entry("Ascorbic Acid", quantity=500.0, unit="mg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].classification == "keep"

    def test_fish_oil_matches_omega_3_rule(self):
        entries = [_entry("Fish Oil", quantity=1100.0, unit="mg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code != "UNMATCHED_CATALOG"
        assert classifications[0].classification == "keep"

    def test_retinol_matches_vitamin_a_rule(self):
        entries = [_entry("Retinol", quantity=800.0, unit="mcg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert classifications[0].reason_code != "UNMATCHED_CATALOG"
        assert classifications[0].classification == "keep"

    def test_b_complex_aliases_match_rules(self):
        entries = [
            _entry("Thiamin", quantity=1.2, unit="mg"),
            _entry("Riboflavin", quantity=1.5, unit="mg"),
            _entry("Niacinamide", quantity=16.0, unit="mg"),
            _entry("Pyridoxine", quantity=1.5, unit="mg"),
            _entry("Folic Acid", quantity=400.0, unit="mcg"),
            _entry("Vitamin H", quantity=30.0, unit="mcg"),
        ]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert {c.reason_code for c in classifications} == {"WITHIN_RANGE"}
        assert counts.keep == 6

    def test_t23_aliases_match_rules(self):
        entries = [
            _entry("Potassium Iodide", quantity=150.0, unit="mcg"),
            _entry("Selenomethionine", quantity=60.0, unit="mcg"),
            _entry("Copper Gluconate", quantity=900.0, unit="mcg"),
            _entry("Alpha-Tocopherol", quantity=15.0, unit="mg"),
            _entry("MK-7", quantity=120.0, unit="mcg"),
        ]
        classifications, counts, _, _, _, _ = classify_nutrients(entries, RULES_VERSION)
        assert {c.reason_code for c in classifications} == {"WITHIN_RANGE"}
        assert counts.keep == 5


# ---------------------------------------------------------------------------
# Section 6: Profile-aware thresholds (per_life_stage selection)
# ---------------------------------------------------------------------------


class TestProfileContext:
    def test_iron_below_for_pregnant_above_for_adult(self):
        """
        Iron 14 mg = adult RDA exactly (keep), but pregnant RDA is 27 mg
        → same intake should be BELOW_REFERENCE_INTAKE for pregnant.
        """
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        # Adult — at RDA → keep
        classifications, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult"}
        )
        assert classifications[0].classification == "keep"

        # Pregnant — well below 27 → consider_adding
        classifications, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"pregnancy_status": "pregnant"}
        )
        assert classifications[0].reason_code == "BELOW_REFERENCE_INTAKE"
        assert classifications[0].classification == "consider_adding"

    def test_calcium_ul_lower_for_senior(self):
        """
        Senior Calcium UL is 2000 mg vs adult 2500 mg.
        2200 mg → adult keep, senior reduce.
        """
        entries = [_entry("Calcium", quantity=2200.0, unit="mg")]
        # Adult — within range
        _, _, _, status_adult, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult"}
        )
        assert status_adult == "on_track"

        # Senior — over UL
        classifications, _, _, status_senior, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "senior"}
        )
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert status_senior == "attention_needed"

    def test_vitamin_d_child_ul_stricter(self):
        """
        Child Vitamin D UL is 2500 IU vs adult 4000 IU. 3000 IU → child reduce.
        """
        entries = [_entry("Vitamin D", quantity=3000.0, unit="IU")]
        classifications, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "child"}
        )
        assert classifications[0].reason_code == "ABOVE_UPPER_LIMIT"

        classifications, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult"}
        )
        assert classifications[0].reason_code == "WITHIN_RANGE"

    def test_pregnancy_status_overrides_life_stage(self):
        """A pregnant adult must be evaluated as 'pregnant', not 'adult'."""
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        classifications, _, _, _, _, _ = classify_nutrients(
            entries,
            RULES_VERSION,
            {"life_stage": "adult", "pregnancy_status": "pregnant"},
        )
        # Pregnant RDA = 27, so 14 mg is below
        assert classifications[0].reason_code == "BELOW_REFERENCE_INTAKE"

    def test_no_profile_defaults_to_adult(self):
        """When profile_context is None, behave as adult."""
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        classifications, _, _, _, _, _ = classify_nutrients(entries, RULES_VERSION, None)
        assert classifications[0].classification == "keep"  # adult RDA = 14

    def test_unknown_life_stage_falls_back_to_adult(self):
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        classifications, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "alien"}
        )
        assert classifications[0].classification == "keep"

    def test_demographic_threshold_prefers_age_sex_override(self):
        threshold = {
            "value": 100,
            "per_life_stage": {"adult": 90},
            "per_age_band": {"adult": 80},
            "per_sex": {"female": 70},
            "per_demographic": {
                "adult:female": 60,
                "adult:adult:female": 50,
            },
        }
        assert _resolve_threshold(
            threshold,
            "adult",
            {"age_band": "adult", "sex": "female"},
        ) == 50

    def test_demographic_threshold_falls_back_to_life_stage(self):
        threshold = {
            "value": 100,
            "per_life_stage": {"senior": 80},
        }
        assert _resolve_threshold(
            threshold,
            "senior",
            {"age_band": "senior", "gender": "prefer_not_to_say"},
        ) == 80

    def test_vitamin_a_uses_sex_specific_threshold(self):
        entries = [_entry("Vitamin A", quantity=700.0, unit="mcg")]

        classifications, _, _, _, _, _ = classify_nutrients(
            entries,
            RULES_VERSION,
            {"life_stage": "adult", "age_band": "adult", "sex": "female"},
        )
        assert classifications[0].reason_code == "WITHIN_RANGE"

        classifications, _, _, _, _, _ = classify_nutrients(
            entries,
            RULES_VERSION,
            {"life_stage": "adult", "age_band": "adult", "sex": "male"},
        )
        assert classifications[0].reason_code == "BELOW_REFERENCE_INTAKE"


# ---------------------------------------------------------------------------
# Section 7: Interaction warnings
# ---------------------------------------------------------------------------


class TestInteractionWarnings:
    def test_iron_calcium_co_occurrence_emits_warning(self):
        entries = [
            _entry("Iron", quantity=14.0, unit="mg"),
            _entry("Calcium", quantity=800.0, unit="mg"),
        ]
        _, _, _, _, warnings, _ = classify_nutrients(entries, RULES_VERSION)
        warning_keys = {w.warning_key for w in warnings}
        assert "interaction.iron_calcium_absorption" in warning_keys

    def test_iron_alone_no_interaction_warning(self):
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        _, _, _, _, warnings, _ = classify_nutrients(entries, RULES_VERSION)
        assert warnings == []


# ---------------------------------------------------------------------------
# Section 8: Cost insights
# ---------------------------------------------------------------------------


class TestReferenceSourceSwitching:
    """
    Each user picks one of four national reference tables (KDCA/NIH/CNS/MHLW).
    Same nutrient + same profile must produce different classifications when
    the underlying RDA / UL differ between sources.
    """

    def test_iron_adult_differs_kdca_vs_cns(self):
        """KDCA adult Iron RDA = 14, CNS = 16. Intake of 14 mg → keep on KDCA, below on CNS."""
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        kdca, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult", "reference_source": "kdca"}
        )
        cns, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult", "reference_source": "cns"}
        )
        assert kdca[0].reason_code == "WITHIN_RANGE"
        assert cns[0].reason_code == "BELOW_REFERENCE_INTAKE"

    def test_vitamin_d_child_ul_stricter_in_cns_than_nih(self):
        """Vitamin D child UL: KDCA 2500, NIH 3000, CNS 1200, MHLW 1500. 1500 IU intake
        crosses the UL only on CNS (and is exactly at the MHLW boundary)."""
        entries = [_entry("Vitamin D", quantity=1500.0, unit="IU")]
        cns, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "child", "reference_source": "cns"}
        )
        nih, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "child", "reference_source": "nih"}
        )
        assert cns[0].reason_code == "ABOVE_UPPER_LIMIT"
        assert nih[0].reason_code != "ABOVE_UPPER_LIMIT"

    def test_omega3_pregnant_higher_on_mhlw(self):
        """MHLW pregnant Omega-3 reference is 1800 mg; KDCA is 1400.
        1500 mg intake passes KDCA but is below MHLW."""
        entries = [_entry("Omega-3", quantity=1500.0, unit="mg")]
        kdca, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION,
            {"life_stage": "adult", "pregnancy_status": "pregnant", "reference_source": "kdca"},
        )
        mhlw, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION,
            {"life_stage": "adult", "pregnancy_status": "pregnant", "reference_source": "mhlw"},
        )
        assert kdca[0].reason_code == "WITHIN_RANGE"
        assert mhlw[0].reason_code == "BELOW_REFERENCE_INTAKE"

    def test_unknown_source_falls_back_to_kdca(self):
        """An unknown reference_source value must not crash; it falls back to kdca."""
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        result, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult", "reference_source": "alien"}
        )
        # KDCA adult Iron RDA = 14 → keep
        assert result[0].classification == "keep"

    def test_default_source_is_kdca_when_field_missing(self):
        """profile_context without a reference_source key still works (kdca default)."""
        entries = [_entry("Iron", quantity=14.0, unit="mg")]
        result, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult"}
        )
        assert result[0].classification == "keep"


class TestCostInsights:
    def test_duplicate_group_emits_cost_insight(self):
        entries = [
            _entry("Vitamin D", quantity=600.0, unit="IU", entry_id="e1"),
            _entry("Vitamin D3", quantity=600.0, unit="IU", entry_id="e2"),
        ]
        _, _, _, _, _, insights = classify_nutrients(entries, RULES_VERSION)
        assert len(insights) == 1
        assert insights[0].insight_key == "cost.duplicate_nutrient_saving"
        assert "vitamin_d" in (insights[0].insight_params or {}).get("nutrient_group", "")

    def test_no_duplicates_no_cost_insight(self):
        entries = [_entry("Vitamin D", quantity=600.0, unit="IU")]
        _, _, _, _, _, insights = classify_nutrients(entries, RULES_VERSION)
        assert insights == []
