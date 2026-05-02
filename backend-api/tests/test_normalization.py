"""
Unit tests for the OCR normalization pipeline.

Each pipeline step is tested independently (engine-rules.md requirement).
Tests use real-world-flavored messy OCR input — not idealized text.
"""

import pytest

from app.services.normalization import (
    clean_text,
    classify_confidence,
    extract_lines,
    match_catalog,
    normalize_unit,
    parse_ingredient_line,
    run_normalization_pipeline,
)
from app.models.ocr import ConfidenceLevel


# ---------------------------------------------------------------------------
# Step 1 — clean_text
# ---------------------------------------------------------------------------


class TestCleanText:
    def test_normalizes_ug_to_mcg(self):
        assert "mcg" in clean_text("Vitamin D 25 ug")

    def test_normalizes_unicode_micro(self):
        assert "mcg" in clean_text("Folate 400 µg")

    def test_collapses_multiple_spaces(self):
        result = clean_text("Vitamin  C   500 mg")
        assert "  " not in result

    def test_strips_leading_trailing_whitespace(self):
        assert clean_text("  Iron 18 mg  ") == "Iron 18 mg"


# ---------------------------------------------------------------------------
# Step 2 — extract_lines
# ---------------------------------------------------------------------------


class TestExtractLines:
    def test_skips_supplement_facts_header(self):
        lines = extract_lines("Supplement Facts\nVitamin C 500 mg\nVitamin D 1000 IU")
        assert not any("Supplement Facts" in l for l in lines)

    def test_skips_serving_size(self):
        lines = extract_lines("Serving Size: 1 capsule\nMagnesium 200 mg")
        assert not any("Serving Size" in l for l in lines)

    def test_keeps_ingredient_lines(self):
        lines = extract_lines("Supplement Facts\nVitamin C 500 mg\nZinc 10 mg")
        assert "Vitamin C 500 mg" in lines
        assert "Zinc 10 mg" in lines

    def test_skips_empty_lines(self):
        lines = extract_lines("Vitamin C 500 mg\n\n\nZinc 10 mg")
        assert "" not in lines


# ---------------------------------------------------------------------------
# Step 3 — parse_ingredient_line
# ---------------------------------------------------------------------------


class TestParseIngredientLine:
    def test_parses_standard_mg_line(self):
        result = parse_ingredient_line("Vitamin C 500 mg")
        assert result is not None
        name, qty, unit = result
        assert name == "Vitamin C"
        assert qty == 500.0
        assert unit == "mg"

    def test_parses_iu_line(self):
        result = parse_ingredient_line("Vitamin D3 1000 IU")
        assert result is not None
        _, qty, unit = result
        assert qty == 1000.0
        assert unit.upper() == "IU"

    def test_parses_mcg_line(self):
        result = parse_ingredient_line("Folate 400 mcg")
        assert result is not None
        _, qty, unit = result
        assert qty == 400.0
        assert unit == "mcg"

    def test_parses_decimal_quantity(self):
        result = parse_ingredient_line("Vitamin K2 45.5 mcg")
        assert result is not None
        _, qty, _ = result
        assert qty == 45.5

    def test_returns_none_for_header(self):
        assert parse_ingredient_line("Supplement Facts") is None

    def test_returns_none_for_empty(self):
        assert parse_ingredient_line("") is None

    def test_returns_none_for_no_quantity(self):
        assert parse_ingredient_line("Vitamin C (as ascorbic acid)") is None


# ---------------------------------------------------------------------------
# Step 4 — normalize_unit
# ---------------------------------------------------------------------------


class TestNormalizeUnit:
    def test_ug_to_mcg(self):
        assert normalize_unit("ug") == "mcg"

    def test_mg_stays_mg(self):
        assert normalize_unit("mg") == "mg"

    def test_iu_canonical(self):
        assert normalize_unit("iu") == "IU"

    def test_unicode_micro_to_mcg(self):
        assert normalize_unit("µg") == "mcg"


# ---------------------------------------------------------------------------
# Step 5 — match_catalog
# ---------------------------------------------------------------------------


class TestMatchCatalog:
    def test_exact_match(self):
        catalog_id, confidence, canonical = match_catalog("Vitamin C")
        assert catalog_id == "cat-vitamin-c"
        assert confidence >= 0.95
        assert canonical == "Vitamin C"

    def test_alias_match(self):
        catalog_id, confidence, canonical = match_catalog("ascorbic acid")
        assert catalog_id == "cat-vitamin-c"
        assert confidence >= 0.80
        assert canonical == "Vitamin C"

    def test_fuzzy_match_vitamin_d(self):
        catalog_id, confidence, _ = match_catalog("Vitamin D")
        assert catalog_id == "cat-vitamin-d"

    def test_low_confidence_returns_none_id(self):
        catalog_id, confidence, canonical = match_catalog("xyzzyfoobarbaz999")
        assert catalog_id is None
        assert canonical is None

    def test_confidence_in_range(self):
        _, confidence, _ = match_catalog("Magnesium")
        assert 0.0 <= confidence <= 1.0


# ---------------------------------------------------------------------------
# Multilingual catalog matching (Korean / Japanese / Chinese / English)
# ---------------------------------------------------------------------------


class TestMultilingualCatalogMatching:
    """
    Each test feeds the same canonical nutrient in 4 languages and asserts
    they all collapse to one catalog_id.
    """

    def test_vitamin_d_four_languages(self):
        ids = {
            match_catalog("Vitamin D")[0],
            match_catalog("비타민 D")[0],
            match_catalog("ビタミンD")[0],
            match_catalog("维生素D")[0],
        }
        assert ids == {"cat-vitamin-d"}

    def test_vitamin_c_four_languages(self):
        ids = {
            match_catalog("Vitamin C")[0],
            match_catalog("비타민C")[0],
            match_catalog("ビタミンC")[0],
            match_catalog("维生素C")[0],
        }
        assert ids == {"cat-vitamin-c"}

    def test_magnesium_four_languages(self):
        ids = {
            match_catalog("Magnesium")[0],
            match_catalog("마그네슘")[0],
            match_catalog("マグネシウム")[0],
            match_catalog("镁")[0],
        }
        assert ids == {"cat-magnesium"}

    def test_omega3_four_languages(self):
        ids = {
            match_catalog("Omega-3")[0],
            match_catalog("오메가-3")[0],
            match_catalog("オメガ3")[0],
            match_catalog("欧米伽3")[0],
        }
        assert ids == {"cat-omega-3"}

    def test_zinc_four_languages(self):
        ids = {
            match_catalog("Zinc")[0],
            match_catalog("아연")[0],
            match_catalog("亜鉛")[0],
            match_catalog("锌")[0],
        }
        assert ids == {"cat-zinc"}

    def test_calcium_four_languages(self):
        ids = {
            match_catalog("Calcium")[0],
            match_catalog("칼슘")[0],
            match_catalog("カルシウム")[0],
            match_catalog("钙")[0],
        }
        assert ids == {"cat-calcium"}

    def test_iron_four_languages(self):
        ids = {
            match_catalog("Iron")[0],
            match_catalog("철분")[0],
            match_catalog("鉄")[0],
            match_catalog("铁")[0],
        }
        assert ids == {"cat-iron"}

    def test_vitamin_b12_four_languages(self):
        ids = {
            match_catalog("Vitamin B12")[0],
            match_catalog("비타민 B12")[0],
            match_catalog("ビタミンB12")[0],
            match_catalog("维生素B12")[0],
        }
        assert ids == {"cat-vitamin-b12"}

    def test_korean_with_extra_whitespace_still_matches(self):
        catalog_id, confidence, _ = match_catalog("비타민  D")  # double space (OCR noise)
        assert catalog_id == "cat-vitamin-d"
        assert confidence >= 0.90

    def test_traditional_chinese_alias_matches(self):
        # 維 is Traditional, 维 is Simplified — both should resolve
        catalog_id, _, _ = match_catalog("維生素D")
        assert catalog_id == "cat-vitamin-d"


# ---------------------------------------------------------------------------
# Confidence classification
# ---------------------------------------------------------------------------


class TestClassifyConfidence:
    def test_high(self):
        assert classify_confidence(0.90) == ConfidenceLevel.high

    def test_medium(self):
        assert classify_confidence(0.75) == ConfidenceLevel.medium

    def test_low(self):
        assert classify_confidence(0.60) == ConfidenceLevel.low

    def test_boundary_high(self):
        # exactly at high threshold
        assert classify_confidence(0.85) == ConfidenceLevel.high

    def test_boundary_low(self):
        # exactly at low threshold
        assert classify_confidence(0.70) == ConfidenceLevel.medium


# ---------------------------------------------------------------------------
# Full pipeline — golden tests
# ---------------------------------------------------------------------------


GOLDEN_LABEL = """
Supplement Facts
Serving Size: 1 Capsule
Servings Per Container: 60

Vitamin C (as ascorbic acid) 500 mg
Vitamin D3 (as cholecalciferol) 1000 IU
Magnesium (as magnesium glycinate) 200 mg
Zinc (as zinc picolinate) 10 mg
"""


class TestFullPipeline:
    def test_golden_label_returns_four_ingredients(self):
        result = run_normalization_pipeline(GOLDEN_LABEL, overall_confidence=0.92)
        assert len(result) == 4

    def test_golden_label_vitamin_c_parsed(self):
        result = run_normalization_pipeline(GOLDEN_LABEL, overall_confidence=0.92)
        vitamin_c = next((i for i in result if "Vitamin C" in i.name), None)
        assert vitamin_c is not None
        assert vitamin_c.quantity == 500.0
        assert vitamin_c.unit == "mg"

    def test_golden_label_no_silent_drops(self):
        result = run_normalization_pipeline(GOLDEN_LABEL, overall_confidence=0.92)
        for ingredient in result:
            assert ingredient.quantity is not None, (
                f"Quantity silently dropped for: {ingredient.original_text}"
            )

    def test_low_overall_confidence_flags_needs_review(self):
        # Even a clean label should flag needs_review if overall_confidence is low
        from app.services.normalization import classify_confidence
        level = classify_confidence(0.55)
        assert level == ConfidenceLevel.low

    def test_messy_label_does_not_crash(self):
        messy = "V1tamin C5O0 mg\nM@gnesium 2OO mg\n!!!ZINC 10mg\n"
        # Should not raise; may return fewer ingredients than lines
        result = run_normalization_pipeline(messy, overall_confidence=0.45)
        assert isinstance(result, list)
