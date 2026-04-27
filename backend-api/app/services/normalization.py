"""
OCR normalization pipeline for supplement labels.

Pipeline (each step is independently testable):
  1. clean_text       — trim whitespace, fix common OCR confusions
  2. extract_lines    — split into candidate ingredient lines
  3. parse_ingredient — extract name, quantity, unit from one line
  4. normalize_unit   — convert to canonical unit
  5. catalog_match    — fuzzy match name against supplements_catalog

See docs/product/engine-rules.md for full pipeline spec and threshold definitions.
"""

import re
from typing import Optional

from rapidfuzz import fuzz, process

from app.config import settings
from app.models.ocr import ConfidenceLevel, NormalizedIngredient

# ---------------------------------------------------------------------------
# Unit conversion constants (explicit, not magic numbers)
# ---------------------------------------------------------------------------

# All quantities normalized to mg internally for comparison; displayed in
# original canonical unit in the response.
_UNIT_ALIASES: dict[str, str] = {
    # microgram variants
    "mcg": "mcg",
    "ug": "mcg",
    "µg": "mcg",
    "μg": "mcg",
    # milligram
    "mg": "mg",
    # gram
    "g": "g",
    # international unit
    "iu": "IU",
    "IU": "IU",
}

# IU→mcg conversion factors by ingredient name keyword (lower-cased).
# Source: NIH Office of Dietary Supplements.
IU_TO_MCG: dict[str, float] = {
    "vitamin a": 0.3,        # 1 IU retinol = 0.3 mcg
    "vitamin d": 0.025,      # 1 IU vitamin D = 0.025 mcg
    "vitamin e": 0.67,       # 1 IU d-alpha-tocopherol = 0.67 mg (treat as mg)
    "beta-carotene": 0.6,    # 1 IU beta-carotene = 0.6 mcg
}

# ---------------------------------------------------------------------------
# Step 1 — Text cleanup
# ---------------------------------------------------------------------------

# Common OCR confusions in supplement labels
_OCR_SUBSTITUTIONS: list[tuple[re.Pattern, str]] = [
    (re.compile(r"\b0(?=[A-Za-z])"), "O"),   # 0Mega → Omega (context-dependent)
    (re.compile(r"(?<=[A-Za-z])0\b"), "o"),   # Vitam0n → Vitamin
    (re.compile(r"\bI(?=U\b)"), "I"),          # IU already fine
    (re.compile(r"ug\b"), "mcg"),              # ug → mcg
    (re.compile(r"µg|μg"), "mcg"),             # unicode micro
    (re.compile(r"[^\S\n]{2,}"), " "),         # collapse horizontal whitespace only (preserve newlines)
]


def clean_text(raw: str) -> str:
    """Apply OCR confusion fixes and whitespace normalization."""
    text = raw
    for pattern, replacement in _OCR_SUBSTITUTIONS:
        text = pattern.sub(replacement, text)
    return text.strip()


# ---------------------------------------------------------------------------
# Step 2 — Line extraction
# ---------------------------------------------------------------------------

# Lines that are likely headers, not ingredients
_SKIP_PATTERNS: list[re.Pattern] = [
    re.compile(r"supplement facts", re.IGNORECASE),
    re.compile(r"serving size", re.IGNORECASE),
    re.compile(r"servings per container", re.IGNORECASE),
    re.compile(r"amount per serving", re.IGNORECASE),
    re.compile(r"^%\s*daily value", re.IGNORECASE),
    re.compile(r"^\*\s*percent daily", re.IGNORECASE),
    re.compile(r"other ingredients?", re.IGNORECASE),
    # Korean label headers
    re.compile(r"영양성분", re.IGNORECASE),       # Nutrition facts
    re.compile(r"1회\s*제공량", re.IGNORECASE),  # Serving size
    re.compile(r"총\s*내용량", re.IGNORECASE),   # Total content
    re.compile(r"기타\s*성분", re.IGNORECASE),   # Other ingredients
    re.compile(r"^%\s*영양소\s*기준치", re.IGNORECASE),  # % DV
    re.compile(r"원재료명", re.IGNORECASE),       # Ingredient list header
]


def extract_lines(text: str) -> list[str]:
    """Split cleaned text into candidate ingredient lines, skipping headers."""
    lines = [line.strip() for line in text.splitlines()]
    return [
        line
        for line in lines
        if line and not any(p.search(line) for p in _SKIP_PATTERNS)
    ]


# ---------------------------------------------------------------------------
# Step 3 — Ingredient parsing (name + quantity + raw unit)
# ---------------------------------------------------------------------------

# Multilingual character class: Latin + Korean (Hangul) + Japanese (Kana) + CJK
_WORD_CHAR = r"A-Za-z가-힣぀-ヿ一-鿿"

# Pattern: optional leading bullet/dash, then name, then quantity + unit.
# Single CJK characters (e.g. "鉄", "铁", "钙") are common ingredient names in
# Japanese / Chinese labels, so the name body uses `*?` (zero-or-more) rather
# than `+?` to accept a one-character name.
_INGREDIENT_PATTERN = re.compile(
    r"^[-•·]?\s*"
    r"(?P<name>[" + _WORD_CHAR + r"][" + _WORD_CHAR + r"""0-9 ,()\-'\.]*?)"""
    r"\s+"
    r"(?P<quantity>\d+(?:[.,]\d+)?)"
    r"\s*"
    r"(?P<unit>mcg|mg|g|IU|iu|ug|µg|μg)"
    r"(?:\s|$)",
    re.IGNORECASE,
)


def parse_ingredient_line(line: str) -> Optional[tuple[str, float, str]]:
    """
    Parse one line into (name, quantity, raw_unit).
    Returns None if the line does not match the ingredient pattern.
    """
    match = _INGREDIENT_PATTERN.match(line)
    if not match:
        return None
    name = match.group("name").strip().rstrip(",").strip()
    quantity_str = match.group("quantity")
    raw_unit = match.group("unit")
    # Treat comma as thousands separator (1,000 → 1000), not decimal point.
    # Real decimal values on supplement labels use a dot (e.g. 0.5 mg).
    quantity_str = quantity_str.replace(",", "")
    try:
        quantity = float(quantity_str)
    except ValueError:
        return None
    return name, quantity, raw_unit


# ---------------------------------------------------------------------------
# Step 4 — Unit normalization
# ---------------------------------------------------------------------------


def normalize_unit(raw_unit: str) -> str:
    """Map raw unit string to a canonical unit label."""
    return _UNIT_ALIASES.get(raw_unit.lower(), raw_unit.lower())


# ---------------------------------------------------------------------------
# Step 5 — Catalog fuzzy matching
# ---------------------------------------------------------------------------

# In production aliases come from the ingredient_aliases Supabase table
# (4 languages: ko/en/ja/zh, see supabase/migrations/20260427000100_ingredient_aliases.sql).
# The fixture below mirrors that table for offline tests and as a fallback
# when the DB is unreachable. Canonical keys here MUST match the canonical_key
# values in app/analysis/rules/<version>.json so that the normalization
# pipeline produces ingredient names the analysis engine can resolve.
#
# Alias lists are intentionally redundant (canonical name + transliterations
# + common synonyms) so fuzzy matching tolerates OCR noise across languages.
# Korean/Japanese/Chinese aliases use both spaced and unspaced forms because
# OCR output is inconsistent.
CATALOG_FIXTURE: list[dict] = [
    {
        "id": "cat-vitamin-d",
        "name": "Vitamin D",
        "aliases_by_lang": {
            "en": ["Vitamin D", "Vitamin D3", "Vitamin D2", "Cholecalciferol", "Ergocalciferol", "VitD"],
            "ko": ["비타민 D", "비타민D", "비타민 D3", "비타민D3", "콜레칼시페롤"],
            "ja": ["ビタミンD", "ビタミン D", "ビタミンD3", "コレカルシフェロール"],
            "zh": ["维生素D", "维生素 D", "维生素D3", "维生素 D3", "维他命D", "胆钙化醇", "維生素D", "維生素D3"],
        },
    },
    {
        "id": "cat-vitamin-c",
        "name": "Vitamin C",
        "aliases_by_lang": {
            "en": ["Vitamin C", "Ascorbic Acid", "L-Ascorbic Acid", "VitC"],
            "ko": ["비타민 C", "비타민C", "아스코르브산", "아스코르빈산"],
            "ja": ["ビタミンC", "ビタミン C", "アスコルビン酸"],
            "zh": ["维生素C", "维生素 C", "抗坏血酸", "維生素C"],
        },
    },
    {
        "id": "cat-magnesium",
        "name": "Magnesium",
        "aliases_by_lang": {
            "en": ["Magnesium", "Magnesium Oxide", "Magnesium Citrate", "Magnesium Glycinate", "Mg"],
            "ko": ["마그네슘", "산화마그네슘", "구연산마그네슘"],
            "ja": ["マグネシウム", "酸化マグネシウム", "クエン酸マグネシウム"],
            "zh": ["镁", "氧化镁", "柠檬酸镁", "鎂"],
        },
    },
    {
        "id": "cat-omega-3",
        "name": "Omega-3",
        "aliases_by_lang": {
            "en": ["Omega-3", "Omega 3", "Fish Oil", "EPA", "DHA", "EPA+DHA", "n-3 Fatty Acids"],
            "ko": ["오메가-3", "오메가3", "오메가 3", "어유", "EPA", "DHA"],
            "ja": ["オメガ3", "オメガスリー", "魚油", "ぎょゆ"],
            "zh": ["欧米伽3", "欧米伽-3", "鱼油", "魚油"],
        },
    },
    {
        "id": "cat-zinc",
        "name": "Zinc",
        "aliases_by_lang": {
            "en": ["Zinc", "Zn", "Zinc Picolinate", "Zinc Gluconate", "Zinc Oxide"],
            "ko": ["아연", "글루콘산아연"],
            "ja": ["亜鉛", "ジンク"],
            "zh": ["锌", "葡萄糖酸锌", "鋅"],
        },
    },
    {
        "id": "cat-calcium",
        "name": "Calcium",
        "aliases_by_lang": {
            "en": ["Calcium", "Ca", "Calcium Carbonate", "Calcium Citrate"],
            "ko": ["칼슘", "탄산칼슘", "구연산칼슘"],
            "ja": ["カルシウム", "炭酸カルシウム"],
            "zh": ["钙", "碳酸钙", "鈣"],
        },
    },
    {
        "id": "cat-vitamin-b12",
        "name": "Vitamin B12",
        "aliases_by_lang": {
            "en": ["Vitamin B12", "B12", "Cobalamin", "Methylcobalamin", "Cyanocobalamin", "VitB12"],
            "ko": ["비타민 B12", "비타민B12", "코발라민", "메틸코발라민", "시아노코발라민"],
            "ja": ["ビタミンB12", "ビタミン B12", "コバラミン"],
            "zh": ["维生素B12", "维生素 B12", "钴胺素", "鈷胺素"],
        },
    },
    {
        "id": "cat-iron",
        "name": "Iron",
        "aliases_by_lang": {
            "en": ["Iron", "Fe", "Ferrous Sulfate", "Ferrous Fumarate", "Iron Bisglycinate"],
            "ko": ["철", "철분", "황산제일철", "푸마르산제일철"],
            "ja": ["鉄", "鉄分", "アイアン", "硫酸第一鉄"],
            "zh": ["铁", "硫酸亚铁", "鐵"],
        },
    },
]

# Build a flat alias→id map for rapidfuzz. Keys are lower-cased and stripped
# of inner whitespace variation so OCR spacing differences still match.
def _normalise_for_lookup(text: str) -> str:
    """Lowercase + collapse internal whitespace. Used both at lookup time and
    when building the choices map so OCR spacing variants normalise."""
    return re.sub(r"\s+", " ", text.lower()).strip()


_CATALOG_CHOICES: dict[str, str] = {}
for entry in CATALOG_FIXTURE:
    _CATALOG_CHOICES[_normalise_for_lookup(entry["name"])] = entry["id"]
    for lang_aliases in entry.get("aliases_by_lang", {}).values():
        for alias in lang_aliases:
            _CATALOG_CHOICES[_normalise_for_lookup(alias)] = entry["id"]


def match_catalog(name: str) -> tuple[Optional[str], float]:
    """
    Fuzzy-match ingredient name against the multilingual catalog.

    The lookup key is the lowercased, whitespace-collapsed alias text. CJK
    aliases (Korean, Japanese, Chinese) are matched character-by-character;
    rapidfuzz's WRatio handles both Latin and CJK without language hints.

    Returns:
        (catalog_id, match_confidence)  where confidence is 0.0–1.0.
        catalog_id is None if best match score < 60 (hard floor).
    """
    normalised = _normalise_for_lookup(name)

    # Exact-match fast path — when OCR text matches a curated alias verbatim
    # we want confidence 1.0, not whatever WRatio scores it at.
    if normalised in _CATALOG_CHOICES:
        return _CATALOG_CHOICES[normalised], 1.0

    result = process.extractOne(
        normalised,
        _CATALOG_CHOICES.keys(),
        scorer=fuzz.WRatio,
    )
    if result is None:
        return None, 0.0

    matched_key, score, _ = result
    confidence = score / 100.0

    if confidence < 0.60:
        return None, confidence

    catalog_id = _CATALOG_CHOICES[matched_key]
    return catalog_id, confidence


# ---------------------------------------------------------------------------
# Public API — full pipeline
# ---------------------------------------------------------------------------


def classify_confidence(score: float) -> ConfidenceLevel:
    if score >= settings.ocr_high_confidence_threshold:
        return ConfidenceLevel.high
    if score >= settings.ocr_low_confidence_threshold:
        return ConfidenceLevel.medium
    return ConfidenceLevel.low


# Matches a standalone "quantity unit" line (no ingredient name).
# Used by the paired-line strategy.
_QUANTITY_ONLY_PATTERN = re.compile(
    r"^\s*(?P<quantity>\d+(?:[.,]\d+)?)\s*(?P<unit>mcg|mg|g|IU|iu|ug|µg|μg)(?:\s|$)",
    re.IGNORECASE,
)

# Matches a line that is only a name (letters/hangul, no digits or units).
_WORD_CHAR_RE = re.compile(r"[A-Za-z가-힣]")
_NAME_ONLY_PATTERN = re.compile(
    r"^[-•·]?\s*[A-Za-z가-힣぀-ヿ一-鿿][A-Za-z가-힣぀-ヿ一-鿿 ,()\-'\.]*$"
)


def _parse_quantity_line(line: str) -> Optional[tuple[float, str]]:
    match = _QUANTITY_ONLY_PATTERN.match(line)
    if not match:
        return None
    qty_str = match.group("quantity").replace(",", "")
    try:
        return float(qty_str), match.group("unit")
    except ValueError:
        return None


def run_normalization_pipeline(
    raw_text: str,
    overall_confidence: float,
) -> list[NormalizedIngredient]:
    """
    Two-strategy pipeline:

    Strategy 1 (single-line): name + quantity + unit on one line.
      e.g.  "비타민 C 1000 mg"  or  "Vitamin C 1,000mg"

    Strategy 2 (paired-line): name on one line, quantity+unit on the next.
      e.g.  "비타민 C\\n1000 mg"  (common in Korean FDA table OCR output)

    Strategy 1 is tried first for each line. Any line that fails Strategy 1
    is a candidate for Strategy 2 pairing with the following line.
    """
    cleaned = clean_text(raw_text)
    lines = extract_lines(cleaned)

    ingredients: list[NormalizedIngredient] = []
    skip_next = False

    for i, line in enumerate(lines):
        if skip_next:
            skip_next = False
            continue

        # --- Strategy 1: everything on one line ---
        parsed = parse_ingredient_line(line)
        if parsed is not None:
            name, quantity, raw_unit = parsed
            _append_ingredient(ingredients, original_text=line, name=name,
                               quantity=quantity, raw_unit=raw_unit)
            continue

        # --- Strategy 2: name line + quantity line ---
        # Current line looks like a bare name; next line looks like "NNN unit"
        if _NAME_ONLY_PATTERN.match(line) and i + 1 < len(lines):
            qty_parsed = _parse_quantity_line(lines[i + 1])
            if qty_parsed is not None:
                quantity, raw_unit = qty_parsed
                name = line.strip().lstrip("-•· ").rstrip(",").strip()
                _append_ingredient(
                    ingredients,
                    original_text=f"{line} / {lines[i + 1]}",
                    name=name,
                    quantity=quantity,
                    raw_unit=raw_unit,
                )
                skip_next = True
                continue

    return ingredients


def _append_ingredient(
    out: list[NormalizedIngredient],
    *,
    original_text: str,
    name: str,
    quantity: float,
    raw_unit: str,
) -> None:
    canonical_unit = normalize_unit(raw_unit)
    catalog_id, match_confidence = match_catalog(name)
    needs_review = match_confidence < settings.ocr_low_confidence_threshold
    out.append(
        NormalizedIngredient(
            original_text=original_text,
            name=name,
            quantity=quantity,
            unit=canonical_unit,
            catalog_id=catalog_id,
            match_confidence=round(match_confidence, 3),
            needs_review=needs_review,
        )
    )
