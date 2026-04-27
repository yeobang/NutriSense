"""
End-to-end pipeline tests: OCR-style label text → normalize → analyze.

These tests cover the user's actual flow: a 4-language ingredient panel is
fed through Stage 3 (normalization) and the output is consumed by Stage 4
(analysis engine) with profile context (life_stage / pregnancy_status).

What is exercised:
  - run_normalization_pipeline parses real label text in 4 languages
  - The normalised ingredients carry catalog_id and quantity/unit
  - classify_nutrients consumes those ingredients with a profile_context
  - Same product produces different classifications across life stages
  - Cross-language equivalence: a Korean and Japanese label of the same
    product produce identical analysis_run output

What is NOT exercised here:
  - Live Supabase round-trip (covered by tests/test_supplement_rpc_scaffold.py
    when SUPABASE_TEST_URL is set)
  - HTTP routing (covered by tests/test_routes_ocr.py + test_routes_supplements.py)
  - Real Vision API call (covered by tests/test_ocr_service.py with mocks)
"""

from __future__ import annotations

import pytest

from app.analysis.engine import _rules_cache, classify_nutrients
from app.services.normalization import run_normalization_pipeline

RULES_VERSION = "1.0.0"


# ---------------------------------------------------------------------------
# 4-language label fixtures (deliberately in canonical-shipping shape)
# ---------------------------------------------------------------------------

ENGLISH_LABEL = """
Supplement Facts
Serving Size: 1 Tablet

Vitamin D3 1000 IU
Vitamin C 500 mg
Iron 14 mg
Calcium 800 mg
"""

KOREAN_LABEL = """
영양성분
1회 제공량: 1정

비타민D3 1000 IU
비타민C 500 mg
철분 14 mg
칼슘 800 mg
"""

JAPANESE_LABEL = """
栄養成分表示
1日あたり: 1錠

ビタミンD3 1000 IU
ビタミンC 500 mg
鉄 14 mg
カルシウム 800 mg
"""

CHINESE_LABEL = """
营养成分表
每份: 1片

维生素D3 1000 IU
维生素C 500 mg
铁 14 mg
钙 800 mg
"""


# ---------------------------------------------------------------------------
# Helpers — bridge NormalizedIngredient → engine input dict
# ---------------------------------------------------------------------------


def _to_engine_entries(normalized) -> list[dict]:
    """Map run_normalization_pipeline output to classify_nutrients input."""
    return [
        {
            "nutrient_entry_id": f"e_{i}",
            "name": item.name,
            "quantity": item.quantity,
            "unit": item.unit,
            "catalog_id": item.catalog_id,
        }
        for i, item in enumerate(normalized)
    ]


@pytest.fixture(autouse=True)
def _reset_rules_cache():
    """Clear the rules cache so tests pick up the file-on-disk version."""
    _rules_cache.pop(RULES_VERSION, None)
    yield


# ---------------------------------------------------------------------------
# Section 1: Each language extracts the same 4 ingredients
# ---------------------------------------------------------------------------


class TestNormalizationLanguageParity:
    @pytest.mark.parametrize(
        "label, language",
        [
            (ENGLISH_LABEL, "en"),
            (KOREAN_LABEL, "ko"),
            (JAPANESE_LABEL, "ja"),
            (CHINESE_LABEL, "zh"),
        ],
    )
    def test_four_ingredients_extracted(self, label, language):
        normalized = run_normalization_pipeline(label, overall_confidence=0.92)
        assert len(normalized) == 4, f"expected 4 ingredients in {language} label, got {len(normalized)}"

    @pytest.mark.parametrize(
        "label, language",
        [
            (ENGLISH_LABEL, "en"),
            (KOREAN_LABEL, "ko"),
            (JAPANESE_LABEL, "ja"),
            (CHINESE_LABEL, "zh"),
        ],
    )
    def test_all_ingredients_match_catalog(self, label, language):
        normalized = run_normalization_pipeline(label, overall_confidence=0.92)
        unmatched = [i.name for i in normalized if i.catalog_id is None]
        assert unmatched == [], f"unmatched in {language}: {unmatched}"

    def test_languages_resolve_to_same_catalog_ids(self):
        """The 4 ingredients across 4 languages must collapse to the same 4 catalog_ids."""
        ids_per_lang = {}
        for label, lang in [
            (ENGLISH_LABEL, "en"),
            (KOREAN_LABEL, "ko"),
            (JAPANESE_LABEL, "ja"),
            (CHINESE_LABEL, "zh"),
        ]:
            normalized = run_normalization_pipeline(label, overall_confidence=0.92)
            ids_per_lang[lang] = sorted(i.catalog_id for i in normalized)

        # All 4 lists must be identical
        first = ids_per_lang["en"]
        for lang, ids in ids_per_lang.items():
            assert ids == first, f"{lang} catalog_ids diverge from en: {ids} vs {first}"

        # Must include the 4 expected canonical ingredients
        assert set(first) == {
            "cat-vitamin-d", "cat-vitamin-c", "cat-iron", "cat-calcium",
        }


# ---------------------------------------------------------------------------
# Section 2: Cross-language analysis parity (same engine output)
# ---------------------------------------------------------------------------


class TestAnalysisLanguageParity:
    @pytest.mark.parametrize(
        "label, lang",
        [
            (KOREAN_LABEL, "ko"),
            (JAPANESE_LABEL, "ja"),
            (CHINESE_LABEL, "zh"),
        ],
    )
    def test_non_english_labels_match_english_classification(self, label, lang):
        """For an adult profile, Korean/Japanese/Chinese labels must produce
        identical reason_codes to the English label."""
        en_entries = _to_engine_entries(
            run_normalization_pipeline(ENGLISH_LABEL, overall_confidence=0.92)
        )
        other_entries = _to_engine_entries(
            run_normalization_pipeline(label, overall_confidence=0.92)
        )

        en_codes = sorted(c.reason_code for c in classify_nutrients(en_entries, RULES_VERSION)[0])
        other_codes = sorted(c.reason_code for c in classify_nutrients(other_entries, RULES_VERSION)[0])

        assert en_codes == other_codes, (
            f"{lang} reason_codes differ from English: {other_codes} vs {en_codes}"
        )


# ---------------------------------------------------------------------------
# Section 3: Profile context drives different classifications for the same product
# ---------------------------------------------------------------------------


class TestProfileDrivenClassification:
    """
    KOREAN_LABEL contains:
      Vitamin D 1000 IU  — adult RDA 600 / UL 4000  → keep (within range)
      Vitamin C 500 mg   — adult RDA 100 / UL 2000  → keep (within range)
      Iron     14 mg     — adult RDA 14 / pregnant RDA 27 → adult keep, pregnant under
      Calcium  800 mg    — adult RDA 800 / UL 2500 / senior UL 2000 → adult keep
    """

    def test_adult_korean_user_iron_within_range(self):
        entries = _to_engine_entries(
            run_normalization_pipeline(KOREAN_LABEL, overall_confidence=0.92)
        )
        classifications, _, _, status, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult"}
        )
        iron = next(c for c in classifications if "철" in c.name or "Iron" in c.name)
        assert iron.classification == "keep"
        assert iron.reason_code == "WITHIN_RANGE"
        assert status == "on_track"

    def test_pregnant_korean_user_iron_below_reference(self):
        entries = _to_engine_entries(
            run_normalization_pipeline(KOREAN_LABEL, overall_confidence=0.92)
        )
        classifications, counts, _, status, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult", "pregnancy_status": "pregnant"}
        )
        iron = next(c for c in classifications if "철" in c.name or "Iron" in c.name)
        assert iron.classification == "consider_adding"
        assert iron.reason_code == "BELOW_REFERENCE_INTAKE"
        # status is no longer on_track because there's a consider_adding flag
        assert counts.consider_adding >= 1

    def test_senior_korean_user_calcium_at_lower_ul(self):
        # Senior calcium UL is 2000 mg; 800 mg is fine, but a 2200 mg dose would cross UL.
        # We exercise the threshold by injecting an extra 1500 mg of calcium.
        entries = _to_engine_entries(
            run_normalization_pipeline(KOREAN_LABEL, overall_confidence=0.92)
        )
        # Bump the existing calcium entry to 2200 mg
        for e in entries:
            if e["catalog_id"] == "cat-calcium":
                e["quantity"] = 2200.0

        # adult: WITHIN_RANGE
        cls_adult, _, _, _, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "adult"}
        )
        ca_adult = next(c for c in cls_adult if c.catalog_id == "cat-calcium")
        assert ca_adult.reason_code == "WITHIN_RANGE"

        # senior: ABOVE_UPPER_LIMIT
        cls_senior, _, _, status_senior, _, _ = classify_nutrients(
            entries, RULES_VERSION, {"life_stage": "senior"}
        )
        ca_senior = next(c for c in cls_senior if c.catalog_id == "cat-calcium")
        assert ca_senior.reason_code == "ABOVE_UPPER_LIMIT"
        assert status_senior == "attention_needed"

    def test_iron_calcium_interaction_warning_emitted(self):
        """KOREAN_LABEL has both iron and calcium → should emit the absorption warning."""
        entries = _to_engine_entries(
            run_normalization_pipeline(KOREAN_LABEL, overall_confidence=0.92)
        )
        _, _, _, _, warnings, _ = classify_nutrients(entries, RULES_VERSION)
        keys = {w.warning_key for w in warnings}
        assert "interaction.iron_calcium_absorption" in keys


# ---------------------------------------------------------------------------
# Section 4: Mixed-language stack (multiple products from different countries)
# ---------------------------------------------------------------------------


class TestMixedLanguageStack:
    def test_mixed_language_duplicate_detection(self):
        """A user's stack with Korean Vitamin D and English Vitamin D3 →
        duplicate detection still fires because both resolve to the same
        canonical key."""
        ko_entries = _to_engine_entries(
            run_normalization_pipeline(
                "비타민D3 1000 IU", overall_confidence=0.92,
            )
        )
        en_entries = _to_engine_entries(
            run_normalization_pipeline(
                "Vitamin D3 1000 IU", overall_confidence=0.92,
            )
        )
        merged = ko_entries + en_entries
        assert len(merged) == 2

        classifications, counts, _, status, _, _ = classify_nutrients(
            merged, RULES_VERSION, {"life_stage": "adult"}
        )
        codes = {c.reason_code for c in classifications}
        assert "DUPLICATE_NUTRIENT" in codes
        assert counts.reduce == 2
        assert status == "attention_needed"
