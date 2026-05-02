"""
Deterministic analysis engine — rules-based nutrient classification.

Loads rules from app/analysis/rules/<version>.json and applies them to a
list of nutrient entries. Returns one ClassificationItem per entry plus
interaction warnings and cost insights.

PROVISIONAL — see rules/1.0.0.json _meta.status for caveats.

Classification logic (MVP):
  Input: list of nutrient_entry dicts + loaded rules dict

  Per entry:
    1. Look up the nutrient by name/alias in the rules. If not found:
       → UNMATCHED_CATALOG / unclassified
    2. If quantity is None:
       → MISSING_QUANTITY / keep (with warning semantics — cannot reduce what is unknown)
    3. If upper_limit is set and quantity > upper_limit.value:
       → ABOVE_UPPER_LIMIT / reduce
    4. If quantity < reference_intake.value:
       → BELOW_REFERENCE_INTAKE / consider_adding
    5. Otherwise (reference_intake <= quantity <= upper_limit or no UL):
       → WITHIN_RANGE / keep

  Duplicate detection:
    After per-entry classification, group entries by duplicate_group.
    If a duplicate_group appears >1 time across all supplement logs:
      All entries in that group → DUPLICATE_NUTRIENT / reduce
    (This is a simplified pass: it uses canonical key equality, not equivalence map.)

  Timing recommendations:
    Each nutrient rule may define a timing_key (e.g. "timing.with_food").
    This key is passed through to ClassificationItem for mobile display.
    No timing key is set for UNMATCHED_CATALOG entries.

  Interaction warnings:
    After classification, pairwise interactions are checked against the
    interactions[] list in each nutrient rule. Deduplication ensures each
    unique (warning_key, nutrient_a, nutrient_b) pair appears once.

  Cost insights:
    DUPLICATE_NUTRIENT groups generate a "cost.duplicate_saving" insight
    listing the nutrient names in the group. The engine never computes a
    monetary figure — it emits a locale key + affected_nutrients for the
    mobile UI to display contextually.

overall_status derivation:
  'attention_needed' if any reduce in classifications
  'incomplete'       if any unclassified and no reduce
  'on_track'         otherwise (only keep / consider_adding)

summary_display headline_key mapping:
  on_track         → "analysis.summary.on_track"
  attention_needed → "analysis.summary.attention_needed"
  incomplete       → "analysis.summary.incomplete"

Profile-aware thresholds:
  An optional profile_context (life_stage + pregnancy_status) selects the
  applicable RDA / UL from each nutrient rule's per_life_stage block. If the
  rule has per_life_stage[<resolved_stage>], that wins; otherwise the
  top-level value field (adult default) is used. pregnancy_status of
  "pregnant" or "lactating" overrides life_stage.

Not implemented in this pass:
  - Equivalence map (Vitamin D2 ≡ Vitamin D3 for duplicate detection)
  - Conditions/medications-driven contraindication flags
"""

from __future__ import annotations

import json
import logging
from collections import defaultdict
from pathlib import Path
from typing import Any

from app.schemas.analysis import (
    ClassificationItem,
    CostInsight,
    InteractionWarning,
    SummaryCounts,
    SummaryDisplay,
)

logger = logging.getLogger(__name__)

# Cache loaded rules dicts: (version, source) → rules dict
_rules_cache: dict[tuple[str, str], dict] = {}

_RULES_DIR = Path(__file__).parent / "rules"

# Supported national reference sources. Keep in sync with the
# profiles.reference_source CHECK constraint and the rules JSON filenames
# in app/analysis/rules/.
SUPPORTED_SOURCES = ("kdca", "nih", "cns", "mhlw")
DEFAULT_SOURCE = "kdca"


def load_rules(version: str, source: str = DEFAULT_SOURCE) -> dict:
    """
    Load and cache rules from app/analysis/rules/<version>-<source>.json.

    Args:
        version: e.g. "1.0.0"
        source : 'kdca' | 'nih' | 'cns' | 'mhlw' — which national reference
                 table to use. Defaults to 'kdca' for the Korean market.

    Returns:
        Parsed rules dict.

    Raises:
        FileNotFoundError if the rules file doesn't exist.
        ValueError if JSON is malformed.
    """
    if source not in SUPPORTED_SOURCES:
        logger.warning("Unsupported reference source %r, falling back to %s", source, DEFAULT_SOURCE)
        source = DEFAULT_SOURCE

    cache_key = (version, source)
    if cache_key in _rules_cache:
        return _rules_cache[cache_key]

    path = _RULES_DIR / f"{version}-{source}.json"
    if not path.exists():
        raise FileNotFoundError(
            f"Analysis rules file not found: {path}. "
            f"Create backend-api/app/analysis/rules/{version}-{source}.json."
        )

    with path.open("r", encoding="utf-8") as f:
        rules = json.load(f)

    _rules_cache[cache_key] = rules
    logger.info(
        "Loaded analysis rules v%s source=%s (%d nutrients)",
        version,
        source,
        len(rules.get("nutrients", [])),
    )
    return rules


# Cache lookup tables per loaded rules dict id, keyed by id() of the rules
# object. Cleared implicitly when _rules_cache evicts/replaces the dict.
_lookup_cache: dict[int, dict[str, dict]] = {}


def _build_lookup(rules: dict) -> dict[str, dict]:
    """
    Build (and cache) a lowercase name/alias -> nutrient rule lookup.
    Returns {normalised_name: nutrient_rule}.

    Caching: rules dicts are immutable in practice (loaded once and reused
    via _rules_cache). Memoizing on id(rules) avoids rebuilding the lookup
    table on every classify_nutrients call.
    """
    cached = _lookup_cache.get(id(rules))
    if cached is not None:
        return cached

    lookup: dict[str, dict] = {}
    for nutrient in rules.get("nutrients", []):
        lookup[nutrient["canonical_key"].lower()] = nutrient
        lookup[nutrient["display_name"].lower()] = nutrient
        for alias in nutrient.get("aliases", []):
            lookup[alias.lower()] = nutrient
    _lookup_cache[id(rules)] = lookup
    return lookup


def _dummy_id(name: str, idx: int) -> str:
    """Generate a stable placeholder ID when no real nutrient_entry_id is available."""
    return f"entry_{idx}_{name.replace(' ', '_').lower()}"


def _resolve_life_stage(profile_context: dict | None) -> str:
    """
    Resolve which per_life_stage key to use.

    pregnancy_status of "pregnant" or "lactating" wins over life_stage.
    Falls back to "adult" when nothing useful is provided.
    """
    if not profile_context:
        return "adult"
    pregnancy = (profile_context.get("pregnancy_status") or "").lower()
    if pregnancy == "pregnant":
        return "pregnant"
    if pregnancy == "lactating":
        return "lactating"
    stage = (profile_context.get("life_stage") or "adult").lower()
    return stage if stage in {"child", "teen", "adult", "senior", "pregnant", "lactating"} else "adult"


def _resolve_age_band(profile_context: dict | None) -> str | None:
    if not profile_context:
        return None
    band = (profile_context.get("age_band") or "").lower()
    return band if band in {"child", "teen", "adult", "senior"} else None


def _resolve_sex(profile_context: dict | None) -> str | None:
    if not profile_context:
        return None
    sex = (profile_context.get("sex") or "").lower()
    if sex in {"male", "female"}:
        return sex
    gender = (profile_context.get("gender") or "").lower()
    return gender if gender in {"male", "female"} else None


def _demographic_keys(life_stage: str, age_band: str | None, sex: str | None) -> list[str]:
    keys: list[str] = []
    if age_band and sex:
        keys.append(f"{life_stage}:{age_band}:{sex}")
        keys.append(f"{age_band}:{sex}")
    if sex:
        keys.append(f"{life_stage}:{sex}")
        keys.append(sex)
    if age_band:
        keys.append(f"{life_stage}:{age_band}")
        keys.append(age_band)
    keys.append(life_stage)
    return keys


def _resolve_threshold(
    threshold: dict | None,
    life_stage: str,
    profile_context: dict | None = None,
) -> float | None:
    """
    Pick the most specific demographic threshold available.

    Supported optional rule shapes:
      - per_demographic: {"adult:female": 18, "senior:male": 9}
      - per_sex: {"female": 18, "male": 8}
      - per_age_band: {"teen": 11, "senior": 8}
      - per_life_stage: {"pregnant": 27, "adult": 14}

    Existing rules only define per_life_stage today; fallbacks keep current
    behaviour unchanged until source data is expanded.
    Returns None when no threshold is set (e.g. no UL established).
    """
    if not threshold:
        return None
    age_band = _resolve_age_band(profile_context)
    sex = _resolve_sex(profile_context)
    per_demographic = threshold.get("per_demographic") or {}
    for key in _demographic_keys(life_stage, age_band, sex):
        if key in per_demographic:
            return per_demographic[key]
    per_sex = threshold.get("per_sex") or {}
    if sex in per_sex:
        return per_sex[sex]
    per_age_band = threshold.get("per_age_band") or {}
    if age_band in per_age_band:
        return per_age_band[age_band]
    per_stage = threshold.get("per_life_stage") or {}
    if life_stage in per_stage:
        return per_stage[life_stage]
    return threshold.get("value")


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def classify_nutrients(
    nutrient_entries: list[dict[str, Any]],
    rules_version: str,
    profile_context: dict[str, Any] | None = None,
) -> tuple[list[ClassificationItem], SummaryCounts, SummaryDisplay, str, list[InteractionWarning], list[CostInsight]]:
    """
    Classify a flat list of nutrient entry dicts against the loaded rules.

    Args:
        nutrient_entries: List of dicts with keys:
            nutrient_entry_id (str|None), name (str), quantity (float|None),
            unit (str|None), catalog_id (str|None)
        rules_version: e.g. "1.0.0"
        profile_context: Optional demographic context. When provided, RDA / UL
            are resolved from demographic-specific rule values when present,
            falling back to per_life_stage and then top-level adult defaults.
            When None, the top-level value is used.

    Returns:
        (classifications, summary_counts, summary_display, overall_status,
         interaction_warnings, cost_insights)
    """
    source = (profile_context or {}).get("reference_source") or DEFAULT_SOURCE
    rules = load_rules(rules_version, source)
    lookup = _build_lookup(rules)
    life_stage = _resolve_life_stage(profile_context)

    # Phase 1: per-entry classification
    pre_classified: list[dict] = []

    for idx, entry in enumerate(nutrient_entries):
        name = entry.get("name", "")
        quantity = entry.get("quantity")
        unit = entry.get("unit") or "unknown"
        entry_id = entry.get("nutrient_entry_id") or _dummy_id(name, idx)
        catalog_id = entry.get("catalog_id")

        nutrient_rule = lookup.get(name.lower())

        if nutrient_rule is None:
            pre_classified.append({
                "entry_id": entry_id,
                "catalog_id": catalog_id,
                "name": name,
                "quantity": quantity,
                "unit": unit,
                "classification": "unclassified",
                "reason_code": "UNMATCHED_CATALOG",
                "duplicate_group": None,
                "timing_key": None,
                "nutrient_rule": None,
            })
            continue

        if quantity is None:
            pre_classified.append({
                "entry_id": entry_id,
                "catalog_id": catalog_id,
                "name": name,
                "quantity": quantity,
                "unit": nutrient_rule.get("unit", unit),
                "classification": "keep",
                "reason_code": "MISSING_QUANTITY",
                "duplicate_group": nutrient_rule.get("duplicate_group"),
                "timing_key": nutrient_rule.get("timing_key"),
                "nutrient_rule": nutrient_rule,
            })
            continue

        rule_unit = nutrient_rule.get("unit", unit)
        ul_value = _resolve_threshold(nutrient_rule.get("upper_limit"), life_stage, profile_context)
        ref_value = _resolve_threshold(nutrient_rule.get("reference_intake"), life_stage, profile_context)

        if ul_value is not None and quantity > ul_value:
            classification = "reduce"
            reason_code = "ABOVE_UPPER_LIMIT"
        elif ref_value is not None and quantity < ref_value:
            classification = "consider_adding"
            reason_code = "BELOW_REFERENCE_INTAKE"
        else:
            classification = "keep"
            reason_code = "WITHIN_RANGE"

        pre_classified.append({
            "entry_id": entry_id,
            "catalog_id": catalog_id,
            "name": name,
            "quantity": quantity,
            "unit": rule_unit,
            "classification": classification,
            "reason_code": reason_code,
            "duplicate_group": nutrient_rule.get("duplicate_group"),
            "timing_key": nutrient_rule.get("timing_key"),
            "nutrient_rule": nutrient_rule,
        })

    # Phase 2: duplicate detection
    # Count entries per duplicate_group that are not already UNMATCHED/MISSING.
    group_entries: dict[str, list[int]] = defaultdict(list)
    for i, item in enumerate(pre_classified):
        grp = item.get("duplicate_group")
        if grp and item["reason_code"] not in {"UNMATCHED_CATALOG", "MISSING_QUANTITY"}:
            group_entries[grp].append(i)

    for grp, indices in group_entries.items():
        if len(indices) > 1:
            for i in indices:
                pre_classified[i]["classification"] = "reduce"
                pre_classified[i]["reason_code"] = "DUPLICATE_NUTRIENT"

    # Phase 3: build ClassificationItem list (includes timing_key)
    classifications = [
        ClassificationItem(
            nutrient_entry_id=item["entry_id"],
            catalog_id=item["catalog_id"],
            name=item["name"],
            quantity=item["quantity"],
            unit=item["unit"],
            classification=item["classification"],
            reason_code=item["reason_code"],
            timing_key=item.get("timing_key"),
        )
        for item in pre_classified
    ]

    # Phase 4: overall_status + summary
    counts = SummaryCounts(
        reduce=sum(1 for c in classifications if c.classification == "reduce"),
        keep=sum(1 for c in classifications if c.classification == "keep"),
        consider_adding=sum(1 for c in classifications if c.classification == "consider_adding"),
        unclassified=sum(1 for c in classifications if c.classification == "unclassified"),
    )

    if counts.reduce > 0:
        overall_status = "attention_needed"
        headline_key = "analysis.summary.attention_needed"
        body_key = "analysis.summary.attention_needed.body"
    elif counts.unclassified > 0:
        overall_status = "incomplete"
        headline_key = "analysis.summary.incomplete"
        body_key = "analysis.summary.incomplete.body"
    else:
        overall_status = "on_track"
        headline_key = "analysis.summary.on_track"
        body_key = "analysis.summary.on_track.body"

    summary_display = SummaryDisplay(
        headline_key=headline_key,
        body_key=body_key,
        body_params={
            "reduce_count": counts.reduce,
            "consider_count": counts.consider_adding,
            "unclassified_count": counts.unclassified,
        },
    )

    # Phase 5: interaction warnings
    # For each classified entry that has a nutrient rule, check its interactions[]
    # against other classified entries in the same run. Deduplicate by warning_key.
    interaction_warnings = _compute_interaction_warnings(pre_classified)

    # Phase 6: cost insights
    # Duplicate nutrient groups (DUPLICATE_NUTRIENT) flag a cost-saving opportunity.
    cost_insights = _compute_cost_insights(pre_classified, group_entries)

    return classifications, counts, summary_display, overall_status, interaction_warnings, cost_insights


def _compute_interaction_warnings(pre_classified: list[dict]) -> list[InteractionWarning]:
    """
    Check pairwise interactions between all classified nutrients.

    For each nutrient rule that defines interactions[], check if the paired
    nutrient also appears in the pre_classified list. If so, emit a warning.

    Deduplication: each (warning_key, frozenset{nutrient_a, nutrient_b}) pair
    appears at most once regardless of how many entry pairs trigger it.
    """
    # Build a set of canonical_key values present in this run (matched only)
    present_canonical_keys: set[str] = set()
    canonical_key_by_name: dict[str, str] = {}  # lower(display_name) → canonical_key
    for item in pre_classified:
        rule = item.get("nutrient_rule")
        if rule is not None:
            ck = rule.get("canonical_key", "")
            present_canonical_keys.add(ck)
            canonical_key_by_name[rule.get("display_name", "").lower()] = ck
            for alias in rule.get("aliases", []):
                canonical_key_by_name[alias.lower()] = ck

    seen: set[tuple] = set()
    warnings: list[InteractionWarning] = []

    for item in pre_classified:
        rule = item.get("nutrient_rule")
        if rule is None:
            continue
        nutrient_a_key = rule.get("canonical_key", "")
        nutrient_a_display = rule.get("display_name", item["name"])

        for interaction in rule.get("interactions", []):
            paired_key = interaction.get("with_nutrient", "").lower()
            # Look up the paired canonical_key — it might be stored as canonical_key directly
            # (as in 1.0.0.json where "with_nutrient": "calcium" matches the canonical_key)
            partner_canonical = canonical_key_by_name.get(paired_key, paired_key)

            if partner_canonical not in present_canonical_keys:
                continue  # paired nutrient not in this run

            warning_key = interaction.get("warning_key", "")
            severity = interaction.get("severity", "caution")

            # Canonical pair key — order-independent deduplication
            pair_key = (warning_key, frozenset({nutrient_a_key, partner_canonical}))
            if pair_key in seen:
                continue
            seen.add(pair_key)

            # Find display name for partner
            partner_display = next(
                (r.get("display_name", "") for item2 in pre_classified
                 if (r := item2.get("nutrient_rule")) is not None
                 and r.get("canonical_key") == partner_canonical),
                paired_key,
            )

            warnings.append(InteractionWarning(
                warning_key=warning_key,
                severity=severity,
                nutrient_a=nutrient_a_display,
                nutrient_b=partner_display,
            ))

    return warnings


def _compute_cost_insights(
    pre_classified: list[dict],
    group_entries: dict[str, list[int]],
) -> list[CostInsight]:
    """
    Generate cost insights from duplicate nutrient groups.

    Each group with >1 entry (DUPLICATE_NUTRIENT) generates one cost insight
    suggesting the user could save money by consolidating the duplicates.
    """
    cost_insights: list[CostInsight] = []

    for grp, indices in group_entries.items():
        if len(indices) <= 1:
            continue
        affected = [pre_classified[i]["name"] for i in indices]
        cost_insights.append(CostInsight(
            insight_key="cost.duplicate_nutrient_saving",
            insight_params={"nutrient_group": grp, "count": len(indices)},
            affected_nutrients=affected,
        ))

    return cost_insights
