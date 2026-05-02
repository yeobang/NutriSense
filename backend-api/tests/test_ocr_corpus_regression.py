"""
OCR golden corpus contract and regression harness.

The repo cannot ship the 30 real label corpus until images/OCR text are
provided, so metric execution is skipped while the manifest is empty. Once
cases are added, this test computes exact catalog-id precision/recall across
the corpus and enforces the thresholds from the manifest.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.services.normalization import run_normalization_pipeline


CORPUS_DIR = Path(__file__).parent / "fixtures" / "ocr_corpus"
MANIFEST_PATH = CORPUS_DIR / "corpus_manifest.json"
SUPPORTED_LANGUAGES = {"en", "ko", "ja", "zh"}


def _load_manifest() -> dict:
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def _expected_key(item: dict) -> tuple[str | None, str, float | None, str | None]:
    return (
        item.get("catalog_id"),
        item["name"],
        item.get("quantity"),
        item.get("unit"),
    )


def _actual_key(item) -> tuple[str | None, str, float | None, str | None]:
    return (
        item.catalog_id,
        item.name,
        item.quantity,
        item.unit,
    )


class TestOCRCorpusContract:
    def test_manifest_contract(self):
        manifest = _load_manifest()
        assert manifest["version"] == 1
        assert manifest["target_case_count"] == 30
        assert 0 < manifest["minimum_precision"] <= 1
        assert 0 < manifest["minimum_recall"] <= 1
        assert isinstance(manifest["cases"], list)

        ids = [case["id"] for case in manifest["cases"]]
        assert len(ids) == len(set(ids))

        for case in manifest["cases"]:
            assert case["language"] in SUPPORTED_LANGUAGES
            assert (CORPUS_DIR / case["raw_text_path"]).exists()
            assert case["expected_ingredients"]
            for item in case["expected_ingredients"]:
                assert item["name"]
                assert item.get("unit")

    def test_release_corpus_size_gate(self):
        manifest = _load_manifest()
        if len(manifest["cases"]) < manifest["target_case_count"]:
            pytest.skip(
                f"OCR corpus has {len(manifest['cases'])}/"
                f"{manifest['target_case_count']} real-label cases."
            )

    def test_precision_recall_when_cases_exist(self):
        manifest = _load_manifest()
        if not manifest["cases"]:
            pytest.skip("OCR corpus manifest has no real-label cases yet.")

        true_positive = 0
        predicted_total = 0
        expected_total = 0

        for case in manifest["cases"]:
            raw_text = (CORPUS_DIR / case["raw_text_path"]).read_text(encoding="utf-8")
            actual = run_normalization_pipeline(raw_text, overall_confidence=case.get("overall_confidence", 0.92))
            actual_keys = {_actual_key(item) for item in actual}
            expected_keys = {_expected_key(item) for item in case["expected_ingredients"]}

            true_positive += len(actual_keys & expected_keys)
            predicted_total += len(actual_keys)
            expected_total += len(expected_keys)

        precision = true_positive / predicted_total if predicted_total else 0
        recall = true_positive / expected_total if expected_total else 0

        assert precision >= manifest["minimum_precision"]
        assert recall >= manifest["minimum_recall"]

