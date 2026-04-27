# OCR test fixtures

Place real-world supplement label OCR output here as `.txt` files for golden testing.

## Naming convention

```
<product-slug>_ocr_raw.txt      — raw text as returned by Vision API
<product-slug>_expected.json    — expected NormalizedIngredient list
```

## Adding a fixture

1. Photograph a real supplement label.
2. Run the Vision API (or the /ocr/normalize endpoint in dev mode) to get raw text.
3. Save raw text as `<slug>_ocr_raw.txt`.
4. Manually verify the expected output and save as `<slug>_expected.json`.
5. Add a test case in `tests/test_normalization.py` referencing both files.

## Why this matters

Supplement labels vary wildly: multi-column layouts, unusual units (IU mixed with mg),
proprietary blend lines, Korean/English dual-language labels. Each new failure mode
that ships to users should become a fixture so it never regresses.
