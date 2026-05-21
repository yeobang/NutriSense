"""Recovery service — wearable rollup ingest + recovery analyzer orchestration.

Owns the persistence side of the recovery / wearable stream:
  - upsert per-day rollups into wearable_daily_metrics (POST /v1/wearable/rollups)
  - compute per-user baselines over the rolling 28-day / 7-day windows
  - run the deterministic engine
  - persist the result into recovery_summaries

Engine itself lives in `app.recovery.engine` and is pure-Python, deterministic,
no IO. This module is the IO + orchestration layer.
"""

from __future__ import annotations

import logging
import statistics
import uuid
from datetime import date, datetime, timedelta
from typing import Iterable, Optional

from supabase import Client

from app.core.errors import internal_error, not_found
from app.recovery.engine import MIN_BASELINE_DAYS, RULES_VERSION, analyze
from app.recovery.models import (
    MetricSnapshot,
    RecentState,
    RecoveryAnalyzerInput,
    RecoveryAnalyzerOutput,
)
from app.schemas.recovery import (
    RecoverySummary,
    StackInsight,
    WearableDailyRollup,
)


# ---------------------------------------------------------------------------
# Stack ↔ Recovery join — keyword matcher
# ---------------------------------------------------------------------------
# Per topic, the candidate ingredient name fragments to match against user
# nutrient entries (case-insensitive substring). KR + EN both included so a
# user-edited name like "마그네슘 글리시네이트" or "Magnesium Glycinate" both
# match magnesium_and_sleep. Topics not in this map don't generate stack
# insights — that's deliberate (alcohol_and_hrv is exposure-driven, not stack).
_TOPIC_SUPPLEMENT_KEYWORDS: dict[str, tuple[str, ...]] = {
    "magnesium_and_sleep":  ("magnesium", "마그네슘"),
    "iron_and_endurance":   ("iron", "철분", "철"),
    "caffeine_and_sleep":   ("caffeine", "카페인"),
    # Topics added later (vitamin_d, omega_3, etc.) just need a row here —
    # no other code change. Keep the keyword lists short to avoid false matches.
}


def _name_matches_keywords(name: str, keywords: tuple[str, ...]) -> bool:
    """Case-insensitive substring match against any of the keywords."""
    if not name:
        return False
    lower = name.lower()
    return any(kw.lower() in lower for kw in keywords)

logger = logging.getLogger(__name__)


# Rolling window sizes match docs/product/wearable-recovery-spec.md.
BASELINE_WINDOW_DAYS = 28
TRAINING_LOAD_WINDOW_DAYS = 7


_SOURCE_PRIORITY = {
    # Native app sync is freshest and user-local-day aware.
    "apple_health": 0,
    # Garmin is a real device source, but may overlap Apple Watch days.
    "garmin": 1,
    # Export XML is useful for backfill, but should not override live sync.
    "apple_health_export_xml": 2,
}

_ROLLUP_SIGNAL_KEYS = (
    "sleep_hours",
    "deep_sleep_hours",
    "rem_sleep_hours",
    "core_sleep_hours",
    "resting_hr_bpm",
    "hr_p10_bpm",
    "hr_p50_bpm",
    "hr_p90_bpm",
    "hrv_sdnn_ms",
    "respiration_rate",
    "training_load_7d",
)


def _row_signal_count(row: dict) -> int:
    """Number of non-null signal columns in a wearable_daily_metrics row."""
    return sum(1 for key in _ROLLUP_SIGNAL_KEYS if row.get(key) is not None)


def _source_priority(source: str | None) -> int:
    return _SOURCE_PRIORITY.get(source or "", 99)


def _dedupe_metric_rows(rows: list[dict]) -> list[dict]:
    """
    Collapse multiple source rows for the same metric_date into one row.

    Selection rule:
      1. prefer the row with more populated signal columns
      2. tie-break by source priority: apple_health > garmin > export_xml
      3. preserve first-seen order for fully identical rows

    This keeps a Garmin row from overwriting Apple Watch data arbitrarily
    while still allowing Garmin to fill a day when it has more complete data.
    """
    chosen: dict[str, dict] = {}
    for row in rows:
        metric_date = row.get("metric_date")
        if not metric_date:
            continue
        current = chosen.get(metric_date)
        if current is None:
            chosen[metric_date] = row
            continue
        row_key = (_row_signal_count(row), -_source_priority(row.get("source")))
        current_key = (
            _row_signal_count(current),
            -_source_priority(current.get("source")),
        )
        if row_key > current_key:
            chosen[metric_date] = row
    return list(chosen.values())


# ---------------------------------------------------------------------------
# Wearable rollup ingest
# ---------------------------------------------------------------------------


def upsert_wearable_rollups(
    *,
    user_id: str,
    source: str,
    rollups: list[WearableDailyRollup],
    supabase: Client,
) -> int:
    """Upsert a batch of per-day rollups. Returns the count accepted."""
    if not rollups:
        return 0

    payload = []
    for r in rollups:
        payload.append({
            "user_id": user_id,
            "source": source,
            "metric_date": r.metric_date.isoformat(),
            "sleep_hours": r.sleep_hours,
            "deep_sleep_hours": r.deep_sleep_hours,
            "rem_sleep_hours": r.rem_sleep_hours,
            "core_sleep_hours": r.core_sleep_hours,
            "resting_hr_bpm": r.resting_hr_bpm,
            "hr_p10_bpm": r.hr_p10_bpm,
            "hr_p50_bpm": r.hr_p50_bpm,
            "hr_p90_bpm": r.hr_p90_bpm,
            "hrv_sdnn_ms": r.hrv_sdnn_ms,
            "respiration_rate": r.respiration_rate,
            "workouts_summary": r.workouts_summary.model_dump(),
            "training_load_7d": r.training_load_7d,
        })

    try:
        resp = (
            supabase.table("wearable_daily_metrics")
            .upsert(payload, on_conflict="user_id,source,metric_date")
            .execute()
        )
    except Exception as exc:
        logger.error("upsert_wearable_rollups failed for user=%s: %s", user_id, exc)
        # Record the failure on the wearable_connections row so the health-history
        # screen can surface the error without polling the backend logs.
        try:
            supabase.table("wearable_connections").upsert(
                {
                    "user_id": user_id,
                    "source": source,
                    "last_error": str(exc)[:500],
                },
                on_conflict="user_id,source",
            ).execute()
        except Exception:
            pass  # best-effort — don't mask the original error
        raise internal_error("Failed to persist wearable rollups")

    accepted = len(resp.data or [])
    # Clear any previous error and update last_synced_at on success.
    try:
        supabase.table("wearable_connections").upsert(
            {
                "user_id": user_id,
                "source": source,
                "last_synced_at": datetime.utcnow().isoformat(),
                "last_error": None,
            },
            on_conflict="user_id,source",
        ).execute()
    except Exception as exc:
        logger.warning("wearable_connections sync-status update failed: %s", exc)

    return accepted


# ---------------------------------------------------------------------------
# Baseline computation
# ---------------------------------------------------------------------------


def _percentile(values: list[float], p: float) -> Optional[float]:
    """Compute the p-th percentile (0..100). Returns None for empty input."""
    if not values:
        return None
    sorted_values = sorted(values)
    if len(sorted_values) == 1:
        return sorted_values[0]
    # statistics.quantiles uses 100 cuts → returns 99 boundaries; equivalent to
    # percentile via index. Use n=4 for quartiles.
    if p == 50:
        return statistics.median(sorted_values)
    if p in (25, 75):
        cuts = statistics.quantiles(sorted_values, n=4, method="inclusive")
        return cuts[0] if p == 25 else cuts[2]
    # Fallback: linear interpolation
    k = (len(sorted_values) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(sorted_values) - 1)
    return sorted_values[f] + (sorted_values[c] - sorted_values[f]) * (k - f)


def _outlier_filtered(values: list[Optional[float]], *, lo: float, hi: float) -> list[float]:
    """Strip None + values outside [lo, hi]. Per spec: e.g. RHR < 30 or > 120 is dropped."""
    return [v for v in values if v is not None and lo <= v <= hi]


def _baseline_snapshot(
    today_value: Optional[float],
    history: list[Optional[float]],
    *,
    lo: float,
    hi: float,
    recent: Optional[list[Optional[float]]] = None,
) -> MetricSnapshot:
    """Build a MetricSnapshot from today's value + historical values.

    `history` is the full baseline window (e.g. last 28 days excluding today).
    `recent` is the trailing sub-window (e.g. last 7 days excluding today) used
    to compute `recent_p50` for trend evaluation. Pass `None` to skip.
    """
    cleaned = _outlier_filtered(history, lo=lo, hi=hi)
    if today_value is None or today_value < lo or today_value > hi:
        today_clean: Optional[float] = None
    else:
        today_clean = today_value

    p50 = _percentile(cleaned, 50)
    p25 = _percentile(cleaned, 25) if len(cleaned) >= 2 else None
    p75 = _percentile(cleaned, 75) if len(cleaned) >= 2 else None

    recent_p50: Optional[float] = None
    recent_n = 0
    if recent is not None:
        recent_clean = _outlier_filtered(recent, lo=lo, hi=hi)
        recent_p50 = _percentile(recent_clean, 50)
        recent_n = len(recent_clean)

    return MetricSnapshot(
        today=today_clean,
        baseline_p50=p50,
        baseline_p25=p25,
        baseline_p75=p75,
        n_days=len(cleaned),
        recent_p50=recent_p50,
        recent_n_days=recent_n,
    )


# ---------------------------------------------------------------------------
# Public: orchestrate an analyzer run end-to-end
# ---------------------------------------------------------------------------


# Outlier guards per signal — values outside these ranges are excluded from
# baseline. Tuned conservatively to drop sensor errors without truncating real
# variability.
OUTLIER_GUARDS = {
    "resting_hr_bpm":   (30.0, 120.0),
    "hrv_sdnn_ms":      (5.0, 250.0),
    "sleep_hours":      (0.5, 14.0),
    "deep_sleep_hours": (0.0, 5.0),     # >5h of deep sleep is implausible
    "rem_sleep_hours":  (0.0, 5.0),
    "training_load_7d": (0.0, 5000.0),
    "respiration_rate": (5.0, 30.0),
    "hr_p10_bpm":       (30.0, 120.0),
    "hr_p50_bpm":       (40.0, 140.0),
    "hr_p90_bpm":       (50.0, 200.0),
}


RECENT_TREND_WINDOW_DAYS = 7


def _load_metric_history(
    *,
    user_id: str,
    as_of: date,
    supabase: Client,
) -> tuple[
    dict[str, Optional[float]],
    dict[str, list[Optional[float]]],
    dict[str, list[Optional[float]]],
]:
    """Fetch today's rollup (None if missing), the full 28-day baseline window,
    and the trailing 7-day recent sub-window.

    Returns (today_values, history_values, recent_values) keyed by signal name.
    Both history and recent EXCLUDE today.
    """
    window_start = as_of - timedelta(days=BASELINE_WINDOW_DAYS)
    rows = (
        supabase.table("wearable_daily_metrics")
        .select("source, metric_date, sleep_hours, deep_sleep_hours, rem_sleep_hours, "
                "core_sleep_hours, resting_hr_bpm, hr_p10_bpm, hr_p50_bpm, "
                "hr_p90_bpm, hrv_sdnn_ms, respiration_rate, training_load_7d")
        .eq("user_id", user_id)
        .gte("metric_date", window_start.isoformat())
        .lte("metric_date", as_of.isoformat())
        .execute()
        .data
        or []
    )

    today_iso = as_of.isoformat()
    recent_cutoff_iso = (as_of - timedelta(days=RECENT_TREND_WINDOW_DAYS)).isoformat()

    today_values: dict[str, Optional[float]] = {
        "sleep_hours": None,
        "deep_sleep_hours": None,
        "rem_sleep_hours": None,
        "resting_hr_bpm": None,
        "hr_p10_bpm": None,
        "hr_p50_bpm": None,
        "hr_p90_bpm": None,
        "hrv_sdnn_ms": None,
        "respiration_rate": None,
        "training_load_7d": None,
    }
    history_values: dict[str, list[Optional[float]]] = {k: [] for k in today_values}
    recent_values: dict[str, list[Optional[float]]] = {k: [] for k in today_values}

    for r in _dedupe_metric_rows(rows):
        is_today = r["metric_date"] == today_iso
        in_recent = (
            not is_today
            and r["metric_date"] > recent_cutoff_iso
            and r["metric_date"] < today_iso
        )
        for key in today_values:
            v = r.get(key)
            if is_today:
                today_values[key] = v
            else:
                history_values[key].append(v)
                if in_recent:
                    recent_values[key].append(v)

    return today_values, history_values, recent_values


def _build_engine_input(
    *,
    user_id: str,
    as_of: date,
    today_values: dict[str, Optional[float]],
    history_values: dict[str, list[Optional[float]]],
    recent_state: Optional[RecentState],
    recent_values: Optional[dict[str, list[Optional[float]]]] = None,
) -> RecoveryAnalyzerInput:
    metrics: dict[str, MetricSnapshot] = {}
    for key, guard in OUTLIER_GUARDS.items():
        lo, hi = guard
        metrics[key] = _baseline_snapshot(
            today_values.get(key),
            history_values.get(key, []),
            lo=lo,
            hi=hi,
            recent=(recent_values or {}).get(key) if recent_values else None,
        )

    # Derive missing-signals list from the snapshots themselves.
    missing: list[str] = []
    for key, snap in metrics.items():
        if snap.today is None:
            missing.append(key)
        elif snap.n_days < MIN_BASELINE_DAYS:
            missing.append(f"{key}_baseline_short")

    return RecoveryAnalyzerInput(
        user_id=user_id,
        as_of=as_of.isoformat(),
        metrics=metrics,
        recent_state=recent_state or RecentState(),
        missing_signals=missing,
    )


def _persist_summary(
    *,
    user_id: str,
    as_of: date,
    engine_input: RecoveryAnalyzerInput,
    output: RecoveryAnalyzerOutput,
    supabase: Client,
) -> RecoverySummary:
    summary_id = str(uuid.uuid4())
    payload = {
        "id": summary_id,
        "user_id": user_id,
        "as_of": as_of.isoformat(),
        "recovery_status": output.recovery_status,
        "uncertainty_level": output.uncertainty_level,
        "caution_signals": [s.model_dump() for s in output.caution_signals],
        "suggested_focus_areas": output.suggested_focus_areas,
        "subjective_state_alignment": output.subjective_state_alignment,
        "missing_data_warnings": output.missing_data_warnings,
        "suggested_evidence_topics": output.suggested_evidence_topics,
        "input_snapshot": engine_input.model_dump(),
        "rules_version": output.rules_version,
    }
    try:
        resp = (
            supabase.table("recovery_summaries")
            .upsert(payload, on_conflict="user_id,as_of")
            .execute()
        )
    except Exception as exc:
        logger.error("persist recovery_summary failed for user=%s as_of=%s: %s", user_id, as_of, exc)
        raise internal_error("Failed to persist recovery summary")

    row = (resp.data or [{}])[0]
    return RecoverySummary(
        id=row.get("id", summary_id),
        user_id=user_id,
        as_of=as_of,
        recovery_status=output.recovery_status,
        uncertainty_level=output.uncertainty_level,
        caution_signals=output.caution_signals,
        suggested_focus_areas=output.suggested_focus_areas,
        subjective_state_alignment=output.subjective_state_alignment,
        missing_data_warnings=output.missing_data_warnings,
        suggested_evidence_topics=output.suggested_evidence_topics,
        signal_snapshots=_extract_signal_snapshots(engine_input.model_dump()),
        rules_version=output.rules_version,
        created_at=datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
            if row.get("created_at") else datetime.utcnow(),
    )


def run_recovery_analysis(
    *,
    user_id: str,
    as_of: Optional[date],
    recent_state: Optional[RecentState],
    supabase: Client,
) -> RecoverySummary:
    target = as_of or date.today()

    today_values, history_values, recent_values = _load_metric_history(
        user_id=user_id, as_of=target, supabase=supabase
    )
    engine_input = _build_engine_input(
        user_id=user_id,
        as_of=target,
        today_values=today_values,
        history_values=history_values,
        recent_values=recent_values,
        recent_state=recent_state,
    )
    output = analyze(engine_input)
    return _persist_summary(
        user_id=user_id,
        as_of=target,
        engine_input=engine_input,
        output=output,
        supabase=supabase,
    )


def fetch_wearable_connection_status(*, user_id: str, supabase: Client) -> dict:
    """Return a summary of the user's wearable data presence.

    Used by GET /v1/wearable/connection-status. Makes two cheap queries:
      1. Latest row (for last_synced_at and connected flag)
      2. Count + earliest date (aggregate)
    Both are indexed on (user_id, metric_date).
    """
    try:
        latest_resp = (
            supabase.table("wearable_daily_metrics")
            .select("metric_date, created_at")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        logger.error("fetch_wearable_connection_status latest query failed user=%s: %s", user_id, exc)
        return {"connected": False, "last_synced_at": None, "rollup_count": 0, "earliest_date": None}

    if not latest_resp.data:
        return {"connected": False, "last_synced_at": None, "rollup_count": 0, "earliest_date": None}

    last_synced_at = latest_resp.data[0].get("created_at")

    try:
        count_resp = (
            supabase.table("wearable_daily_metrics")
            .select("metric_date", count="exact")
            .eq("user_id", user_id)
            .execute()
        )
        rollup_count = count_resp.count or 0

        earliest_resp = (
            supabase.table("wearable_daily_metrics")
            .select("metric_date")
            .eq("user_id", user_id)
            .order("metric_date", desc=False)
            .limit(1)
            .execute()
        )
        earliest_date = earliest_resp.data[0]["metric_date"] if earliest_resp.data else None
    except Exception as exc:
        logger.warning("fetch_wearable_connection_status aggregate query failed user=%s: %s", user_id, exc)
        rollup_count = 0
        earliest_date = None

    return {
        "connected": True,
        "last_synced_at": last_synced_at,
        "rollup_count": rollup_count,
        "earliest_date": earliest_date,
    }


def fetch_evidence_for_summary(
    *,
    summary: RecoverySummary,
    supabase: Client,
    limit: int = 6,
) -> list[dict]:
    """Resolve summary.suggested_evidence_topics → reviewed evidence_cards rows.
    Returns [] when the topic list is empty or no reviewed content exists yet."""
    from app.services.evidence_service import fetch_by_topics
    if not summary.suggested_evidence_topics:
        return []
    return fetch_by_topics(
        topics=summary.suggested_evidence_topics,
        supabase=supabase,
        limit=limit,
    )


def find_stack_insights_for_summary(
    *,
    user_id: str,
    summary: RecoverySummary,
    evidence_cards: list[dict],
    supabase: Client,
) -> list[StackInsight]:
    """Cross-reference the user's stack with the engine's suggested topics.

    For each topic in `summary.suggested_evidence_topics` that has a known
    supplement-keyword mapping, find every nutrient_entry whose name matches
    and emit one StackInsight. Each insight is also joined to the matching
    reviewed evidence card (passed in to avoid a second DB call) when one
    exists. Returns [] when:
      - the topic list is empty, OR
      - no topic has a known supplement keyword, OR
      - the user has no stack, OR
      - no nutrient name matches any keyword.

    Conservative-by-default: a user supplement that doesn't keyword-match a
    topic produces NO insight — never a fabricated link.
    """
    candidate_topics = [
        t for t in summary.suggested_evidence_topics
        if t in _TOPIC_SUPPLEMENT_KEYWORDS
    ]
    if not candidate_topics:
        return []

    # Fetch the user's active stack with nested nutrient entries. The select
    # mirrors what ai_service uses, but we pull the nutrient_entry id +
    # quantity + unit so we can render the dose comparison later.
    try:
        stack_resp = (
            supabase.table("supplement_logs")
            .select("id, name, nutrient_entries(id, name, quantity, unit, catalog_id)")
            .eq("user_id", user_id)
            .execute()
        )
        stack_rows = stack_resp.data or []
    except Exception as exc:
        logger.warning("Failed to fetch supplement stack for user %s: %s", user_id, exc)
        return []

    # Index evidence cards by topic for O(1) lookup.
    cards_by_topic: dict[str, dict] = {}
    for c in evidence_cards:
        topic = c.get("topic")
        if topic and topic not in cards_by_topic:
            cards_by_topic[topic] = c

    insights: list[StackInsight] = []
    seen: set[tuple[str, str]] = set()  # (topic, nutrient_entry_id) — dedupe across logs

    for topic in candidate_topics:
        keywords = _TOPIC_SUPPLEMENT_KEYWORDS[topic]
        card = cards_by_topic.get(topic)
        for log in stack_rows:
            log_id = log.get("id")
            log_name = log.get("name") or ""
            for entry in (log.get("nutrient_entries") or []):
                entry_name = entry.get("name") or ""
                if not _name_matches_keywords(entry_name, keywords):
                    continue
                key = (topic, str(entry.get("id")))
                if key in seen:
                    continue
                seen.add(key)
                insights.append(
                    StackInsight(
                        topic=topic,
                        supplement_log_id=str(log_id),
                        supplement_name=log_name,
                        matched_nutrient_name=entry_name,
                        current_quantity=entry.get("quantity"),
                        current_unit=entry.get("unit"),
                        evidence_card_id=str(card["id"]) if card else None,
                        evidence_claim=card.get("claim") if card else None,
                    )
                )
    return insights


def fetch_today_recovery(
    *,
    user_id: str,
    supabase: Client,
) -> Optional[RecoverySummary]:
    """
    Latest recovery_summaries row the user would actually find informative.

    Prefer the most recent row whose status is meaningful (fresh / balanced /
    strained); only if none exists, fall back to the most recent
    `insufficient_data` row. This stops the home tab from rendering "데이터
    부족" for a long-time user whose most recent watch-wear day happens to
    lack baseline coverage when they have many older rows that DO carry a
    real read.

    The mobile surface still shows the `as_of` date alongside the status so
    a stale read can never be mistaken for "today's actual answer".
    """
    try:
        meaningful = (
            supabase.table("recovery_summaries")
            .select("*")
            .eq("user_id", user_id)
            .in_("recovery_status", ["fresh", "balanced", "strained"])
            .order("as_of", desc=True)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        logger.error("fetch_today_recovery (meaningful) failed for user=%s: %s", user_id, exc)
        raise internal_error("Failed to fetch recovery summary")

    rows = meaningful.data or []
    if not rows:
        # Fall back to the absolute latest, including insufficient_data —
        # better than null when SOME analyze run has happened for the user.
        try:
            fallback = (
                supabase.table("recovery_summaries")
                .select("*")
                .eq("user_id", user_id)
                .order("as_of", desc=True)
                .limit(1)
                .execute()
            )
        except Exception as exc:
            logger.error("fetch_today_recovery (fallback) failed for user=%s: %s", user_id, exc)
            raise internal_error("Failed to fetch recovery summary")
        rows = fallback.data or []
        if not rows:
            return None

    row = rows[0]
    return RecoverySummary(
        id=row["id"],
        user_id=row["user_id"],
        as_of=date.fromisoformat(row["as_of"]),
        recovery_status=row["recovery_status"],
        uncertainty_level=row["uncertainty_level"],
        caution_signals=row.get("caution_signals") or [],
        suggested_focus_areas=row.get("suggested_focus_areas") or [],
        subjective_state_alignment=row.get("subjective_state_alignment") or "neutral",
        missing_data_warnings=row.get("missing_data_warnings") or [],
        suggested_evidence_topics=row.get("suggested_evidence_topics") or [],
        signal_snapshots=_extract_signal_snapshots(row.get("input_snapshot")),
        rules_version=row.get("rules_version") or RULES_VERSION,
        created_at=datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
            if row.get("created_at") else datetime.utcnow(),
    )


# Keys the mobile SignalCard renders. Order matters only for log readability;
# the dict on the wire is keyed lookup.
_HOME_TAB_SIGNALS = ("sleep_hours", "hrv_sdnn_ms", "resting_hr_bpm")


def _extract_signal_snapshots(
    input_snapshot: Optional[dict],
) -> dict[str, dict]:
    """
    Pull today + baseline percentiles for the 3 home-tab signals out of the
    engine's `input_snapshot.metrics` jsonb that's already persisted with
    every row. Returns a plain dict — Pydantic coerces to SignalSnapshot.

    Defensive: any missing key returns an empty SignalSnapshot (all-null +
    n_days=0). The home tab treats those as "no value, show — / 동기화 후"
    so a partial row never renders as garbage.
    """
    if not isinstance(input_snapshot, dict):
        return {}
    metrics = input_snapshot.get("metrics")
    if not isinstance(metrics, dict):
        return {}
    out: dict[str, dict] = {}
    for key in _HOME_TAB_SIGNALS:
        snap = metrics.get(key)
        if not isinstance(snap, dict):
            continue
        out[key] = {
            "today": snap.get("today"),
            "baseline_p50": snap.get("baseline_p50"),
            "baseline_p25": snap.get("baseline_p25"),
            "baseline_p75": snap.get("baseline_p75"),
            "recent_p50": snap.get("recent_p50"),
            "n_days": snap.get("n_days") or 0,
        }
    return out


def fetch_recovery_history(
    *,
    user_id: str,
    days: int,
    supabase: Client,
) -> list[RecoverySummary]:
    """
    Return the last `days` calendar days of recovery_summaries, newest-first.

    At most one row per calendar date (as_of). If the user ran analyze
    multiple times on the same day the most recently created row wins
    (order by as_of DESC, created_at DESC, then distinct on as_of via Python).
    """
    from datetime import date as date_type, timedelta
    since = (date_type.today() - timedelta(days=days)).isoformat()
    try:
        resp = (
            supabase.table("recovery_summaries")
            .select("*")
            .eq("user_id", user_id)
            .gte("as_of", since)
            .order("as_of", desc=True)
            .order("created_at", desc=True)
            .execute()
        )
    except Exception as exc:
        logger.error("fetch_recovery_history failed for user=%s: %s", user_id, exc)
        raise internal_error("Failed to fetch recovery history")

    rows = resp.data or []
    seen: set[str] = set()
    summaries: list[RecoverySummary] = []
    for row in rows:
        as_of_str = row.get("as_of", "")
        if as_of_str in seen:
            continue
        seen.add(as_of_str)
        summaries.append(
            RecoverySummary(
                id=row["id"],
                user_id=row["user_id"],
                as_of=date.fromisoformat(as_of_str),
                recovery_status=row["recovery_status"],
                uncertainty_level=row["uncertainty_level"],
                caution_signals=row.get("caution_signals") or [],
                suggested_focus_areas=row.get("suggested_focus_areas") or [],
                subjective_state_alignment=row.get("subjective_state_alignment") or "neutral",
                missing_data_warnings=row.get("missing_data_warnings") or [],
                suggested_evidence_topics=row.get("suggested_evidence_topics") or [],
                signal_snapshots=_extract_signal_snapshots(row.get("input_snapshot")),
                rules_version=row.get("rules_version") or RULES_VERSION,
                created_at=datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
                    if row.get("created_at") else datetime.utcnow(),
            )
        )
    return summaries
