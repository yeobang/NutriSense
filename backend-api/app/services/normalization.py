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

# Build a flat alias→(id, canonical_name) map for rapidfuzz. Keys are
# lower-cased and stripped of inner whitespace variation so OCR spacing
# differences still match.
def _normalise_for_lookup(text: str) -> str:
    """Lowercase + collapse internal whitespace. Used both at lookup time and
    when building the choices map so OCR spacing variants normalise."""
    return re.sub(r"\s+", " ", text.lower()).strip()


# Fuzzy threshold. Was 0.60, which mis-routed almost every ingredient not in
# the curated set (e.g. Niacin -> Vitamin D, Selenium -> Magnesium) because
# rapidfuzz.WRatio rewards partial token overlap. 0.88 keeps real OCR-noise
# matches (typos, Unicode width variants) while rejecting unrelated names.
_FUZZY_MATCH_THRESHOLD = 0.88


# Per-language display name for each canonical ingredient. Keyed by the
# English canonical name (as it appears in supplements_catalog.name) so we
# can extend the catalog without re-checking ids. When a language is missing
# we fall back to the English canonical so the UI never shows blank.
#
# Kept in code (not DB) for MVP: 39 canonicals * 4 languages = 156 strings,
# small enough to inline and easy to keep in sync with curated aliases.
LOCALIZED_NAMES: dict[str, dict[str, str]] = {
    # Vitamins
    "Vitamin A":   {"en": "Vitamin A",   "ko": "비타민 A",   "ja": "ビタミンA",   "zh": "维生素A"},
    "Vitamin B1":  {"en": "Vitamin B1",  "ko": "비타민 B1",  "ja": "ビタミンB1",  "zh": "维生素B1"},
    "Vitamin B2":  {"en": "Vitamin B2",  "ko": "비타민 B2",  "ja": "ビタミンB2",  "zh": "维生素B2"},
    "Vitamin B3":  {"en": "Vitamin B3",  "ko": "비타민 B3",  "ja": "ビタミンB3",  "zh": "维生素B3"},
    "Vitamin B6":  {"en": "Vitamin B6",  "ko": "비타민 B6",  "ja": "ビタミンB6",  "zh": "维生素B6"},
    "Vitamin B12": {"en": "Vitamin B12", "ko": "비타민 B12", "ja": "ビタミンB12", "zh": "维生素B12"},
    "Vitamin C":   {"en": "Vitamin C",   "ko": "비타민 C",   "ja": "ビタミンC",   "zh": "维生素C"},
    "Vitamin D":   {"en": "Vitamin D",   "ko": "비타민 D",   "ja": "ビタミンD",   "zh": "维生素D"},
    "Vitamin D3":  {"en": "Vitamin D3",  "ko": "비타민 D3",  "ja": "ビタミンD3",  "zh": "维生素D3"},
    "Vitamin E":   {"en": "Vitamin E",   "ko": "비타민 E",   "ja": "ビタミンE",   "zh": "维生素E"},
    "Vitamin K2":  {"en": "Vitamin K2",  "ko": "비타민 K2",  "ja": "ビタミンK2",  "zh": "维生素K2"},
    "Folate":      {"en": "Folate",      "ko": "엽산",       "ja": "葉酸",       "zh": "叶酸"},
    "Biotin":      {"en": "Biotin",      "ko": "비오틴",     "ja": "ビオチン",   "zh": "生物素"},
    # Minerals
    "Calcium":     {"en": "Calcium",     "ko": "칼슘",       "ja": "カルシウム", "zh": "钙"},
    "Iron":        {"en": "Iron",        "ko": "철",         "ja": "鉄",         "zh": "铁"},
    "Magnesium":   {"en": "Magnesium",   "ko": "마그네슘",   "ja": "マグネシウム","zh": "镁"},
    "Zinc":        {"en": "Zinc",        "ko": "아연",       "ja": "亜鉛",       "zh": "锌"},
    "Iodine":      {"en": "Iodine",      "ko": "요오드",     "ja": "ヨウ素",     "zh": "碘"},
    "Potassium":   {"en": "Potassium",   "ko": "칼륨",       "ja": "カリウム",   "zh": "钾"},
    "Selenium":    {"en": "Selenium",    "ko": "셀레늄",     "ja": "セレン",     "zh": "硒"},
    "Copper":      {"en": "Copper",      "ko": "구리",       "ja": "銅",         "zh": "铜"},
    "Manganese":   {"en": "Manganese",   "ko": "망간",       "ja": "マンガン",   "zh": "锰"},
    "Chromium":    {"en": "Chromium",    "ko": "크롬",       "ja": "クロム",     "zh": "铬"},
    "Molybdenum":  {"en": "Molybdenum",  "ko": "몰리브덴",   "ja": "モリブデン", "zh": "钼"},
    # Other
    "Omega-3":     {"en": "Omega-3",     "ko": "오메가-3",   "ja": "オメガ3",    "zh": "欧米伽-3"},
    "Probiotics":  {"en": "Probiotics",  "ko": "프로바이오틱스", "ja": "プロバイオティクス", "zh": "益生菌"},
    "Coenzyme Q10":{"en": "Coenzyme Q10","ko": "코엔자임 Q10","ja": "コエンザイムQ10","zh": "辅酶Q10"},
    "Melatonin":   {"en": "Melatonin",   "ko": "멜라토닌",   "ja": "メラトニン", "zh": "褪黑素"},
    "Lutein":      {"en": "Lutein",      "ko": "루테인",     "ja": "ルテイン",   "zh": "叶黄素"},
    "Lycopene":    {"en": "Lycopene",    "ko": "라이코펜",   "ja": "リコピン",   "zh": "番茄红素"},
    "Glucosamine": {"en": "Glucosamine", "ko": "글루코사민", "ja": "グルコサミン","zh": "葡萄糖胺"},
    "Curcumin":    {"en": "Curcumin",    "ko": "커큐민",     "ja": "クルクミン", "zh": "姜黄素"},
}


def localize_canonical_name(canonical_name: str, lang: str) -> str:
    """Resolve a canonical English name to its display form in `lang`.

    Falls back to the English canonical when the language entry is missing
    so the UI never has to handle null. Unknown canonicals (catalog grew
    past this dict) also return the English form unchanged.
    """
    entry = LOCALIZED_NAMES.get(canonical_name)
    if not entry:
        return canonical_name
    return entry.get(lang) or entry.get("en") or canonical_name

# Module-level cache: alias_lookup_key -> (catalog_id, canonical_name).
# Populated lazily on first call; the catalog is small (low-hundreds of rows)
# so we keep it fully in memory and rebuild only when explicitly invalidated.
_CATALOG_LOOKUP: dict[str, tuple[str, str]] | None = None


def _build_lookup_from_fixture() -> dict[str, tuple[str, str]]:
    """Cold-start fallback when the DB is unreachable.

    Populates the same alias_text -> (catalog_id, canonical_name) shape so
    callers don't care which source the data came from.
    """
    out: dict[str, tuple[str, str]] = {}
    for entry in CATALOG_FIXTURE:
        canonical_id = entry["id"]
        canonical_name = entry["name"]
        out[_normalise_for_lookup(canonical_name)] = (canonical_id, canonical_name)
        for lang_aliases in entry.get("aliases_by_lang", {}).values():
            for alias in lang_aliases:
                out[_normalise_for_lookup(alias)] = (canonical_id, canonical_name)
    return out


def _build_lookup_from_db() -> dict[str, tuple[str, str]] | None:
    """Load every alias + canonical name from supplements_catalog and
    ingredient_aliases. Returns None if the query fails — caller should
    then use the fixture fallback rather than crashing the OCR call."""
    try:
        from app.core.supabase import get_supabase
        supabase = get_supabase()

        # Pull all catalog rows so we know each canonical id -> display name.
        catalog_rows = (
            supabase.table("supplements_catalog")
            .select("id, name, aliases")
            .execute()
            .data
            or []
        )
        if not catalog_rows:
            return None

        id_to_name: dict[str, str] = {row["id"]: row["name"] for row in catalog_rows}
        out: dict[str, tuple[str, str]] = {}

        # The canonical name itself is a valid alias.
        for row in catalog_rows:
            key = _normalise_for_lookup(row["name"])
            out[key] = (row["id"], row["name"])
            # Pre-aliases column (TEXT[]) — older curated synonyms.
            for alias in row.get("aliases") or []:
                ak = _normalise_for_lookup(alias)
                if ak and ak not in out:
                    out[ak] = (row["id"], row["name"])

        # Multilingual aliases (ko/en/ja/zh).
        alias_rows = (
            supabase.table("ingredient_aliases")
            .select("canonical_ingredient_id, alias_text")
            .execute()
            .data
            or []
        )
        for row in alias_rows:
            canonical_id = row["canonical_ingredient_id"]
            canonical_name = id_to_name.get(canonical_id)
            if not canonical_name:
                continue
            ak = _normalise_for_lookup(row["alias_text"])
            if ak and ak not in out:
                out[ak] = (canonical_id, canonical_name)

        return out
    except Exception:
        return None


def _get_lookup() -> dict[str, tuple[str, str]]:
    global _CATALOG_LOOKUP
    if _CATALOG_LOOKUP is None:
        _CATALOG_LOOKUP = _build_lookup_from_db() or _build_lookup_from_fixture()
    return _CATALOG_LOOKUP


def reload_catalog_lookup() -> int:
    """Force a refresh of the in-memory alias map. Returns the new size.
    Call this after the catalog changes (admin-managed data) or in tests."""
    global _CATALOG_LOOKUP
    _CATALOG_LOOKUP = _build_lookup_from_db() or _build_lookup_from_fixture()
    return len(_CATALOG_LOOKUP)


_PAREN_RE = re.compile(r"\s*\([^)]*\)")


def _strip_parentheticals(text: str) -> str:
    """Remove parenthetical clarifications. e.g.
    "EPA (Eicosapentaenoic Acid)" -> "EPA"
    "비타민 D3 (콜레칼시페롤)"        -> "비타민 D3"
    Many supplement labels suffix the IUPAC / scientific name in parens; the
    bare token is what we want to match against the alias table."""
    return _PAREN_RE.sub("", text).strip()


def match_catalog(
    name: str,
    lang: str = "en",
) -> tuple[Optional[str], float, Optional[str]]:
    """
    Fuzzy-match ingredient name against the multilingual catalog.

    Args:
        name: raw ingredient text (any language) extracted from OCR.
        lang: user's preferred language for the returned canonical name.
              One of "en" | "ko" | "ja" | "zh". Unknown values fall back to
              the English canonical so the UI never sees a blank string.

    Returns:
        (catalog_id, match_confidence, canonical_name)
        canonical_name is the catalog row's name *localized to `lang`*,
        not the raw alias text. catalog_id and canonical_name are None when
        the best match scores below the fuzzy threshold.
    """
    lookup = _get_lookup()
    if not lookup:
        return None, 0.0, None

    # Try the original input first, then a paren-stripped form. Many real
    # labels write "EPA (Eicosapentaenoic Acid)" or "비타민 D3 (콜레칼시페롤)"
    # — the parenthetical pushes WRatio just below threshold so we'd reject a
    # match that the bare token would catch verbatim.
    candidates = [name]
    stripped = _strip_parentheticals(name)
    if stripped and stripped != name:
        candidates.append(stripped)

    best: tuple[Optional[str], float, Optional[str]] = (None, 0.0, None)

    for candidate in candidates:
        normalised = _normalise_for_lookup(candidate)
        if not normalised:
            continue

        # Exact-match fast path — confidence 1.0 regardless of WRatio.
        if normalised in lookup:
            cat_id, canonical_en = lookup[normalised]
            return cat_id, 1.0, localize_canonical_name(canonical_en, lang)

        result = process.extractOne(
            normalised,
            lookup.keys(),
            scorer=fuzz.WRatio,
        )
        if result is None:
            continue
        matched_key, score, _ = result
        confidence = score / 100.0
        if confidence > best[1]:
            cat_id, canonical_en = lookup[matched_key]
            best = (cat_id, confidence, canonical_en)

    cat_id, confidence, canonical_en = best
    if confidence < _FUZZY_MATCH_THRESHOLD:
        return None, confidence, None
    return cat_id, confidence, localize_canonical_name(canonical_en, lang)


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
    catalog_id, match_confidence, canonical_name = match_catalog(name)
    needs_review = match_confidence < settings.ocr_low_confidence_threshold
    out.append(
        NormalizedIngredient(
            original_text=original_text,
            name=canonical_name or name,
            quantity=quantity,
            unit=canonical_unit,
            catalog_id=catalog_id,
            match_confidence=round(match_confidence, 3),
            needs_review=needs_review,
        )
    )
