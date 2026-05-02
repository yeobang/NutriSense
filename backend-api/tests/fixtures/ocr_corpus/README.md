# OCR golden corpus

This directory is the launch gate for real-label OCR regression tests.

## Required corpus shape

- `corpus_manifest.json` lists every real label case.
- Each case points to a raw OCR text file and its expected normalized ingredients.
- Store user/private label photos outside git. Commit only consent-safe raw OCR text and verified ground truth JSON.

## Minimum release target

- 30 total real labels.
- At least 10 Korean labels.
- At least 1 English, 1 Japanese, and 1 Chinese label.
- Include difficult cases: multi-column panels, bilingual Korean/English labels, IU units, mcg/ug/µg variants, excipient-heavy labels, and nutrition-facts false positives.

## Case contract

```json
{
  "id": "kr_multivitamin_001",
  "language": "ko",
  "source": "real_label",
  "raw_text_path": "raw/kr_multivitamin_001.txt",
  "expected_ingredients": [
    {
      "name": "Vitamin D",
      "quantity": 1000,
      "unit": "IU",
      "catalog_id": "cat-vitamin-d"
    }
  ]
}
```

