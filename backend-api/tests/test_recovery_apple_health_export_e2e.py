"""End-to-end recovery roundtrip against the real Apple Health export fixture.

Pipeline under test (service layer = same code path the HTTP routes invoke):

  upsert_wearable_rollups()  ← POST /v1/wearable/rollups
  run_recovery_analysis()    ← POST /v1/recovery/analyze
  fetch_today_recovery()     ← GET  /v1/recovery/today

We exercise the service layer directly rather than the TestClient because
the FastAPI route layer drags in unrelated imports (OCR/normalization stack)
that aren't the focus of this test. The service functions are what the route
handlers call — covering them gives us the true rollups → engine → persist →
read-back roundtrip on real biometric data.

The ground-truth fixture is gitignored — it carries one user's biometrics. When
absent, the test is skipped so CI without the user's export still passes.

Supabase is replaced by an in-memory fake that supports the exact query
chains recovery_service uses: upsert with on_conflict, select+eq+gte+lte,
order+limit. That's enough to exercise the full read/write path without
touching the network or Postgres.
"""

from __future__ import annotations

import json
import uuid
from copy import deepcopy
from datetime import date, datetime, timezone
from pathlib import Path

import pytest

from app.recovery.models import RecentState
from app.schemas.recovery import WearableDailyRollup
from app.services.recovery_service import (
    fetch_today_recovery,
    run_recovery_analysis,
    upsert_wearable_rollups,
)


FIXTURE_DIR = (
    Path(__file__).parent.parent.parent
    / "nutriSenseApp"
    / "__tests__"
    / "fixtures"
)
FIXTURE_PATH = FIXTURE_DIR / "apple-health-export-28d.json"
FULL_FIXTURE_PATH = FIXTURE_DIR / "apple-health-export-FULL.json"

pytestmark = pytest.mark.skipif(
    not FIXTURE_PATH.exists(),
    reason=f"fixture not found at {FIXTURE_PATH}; run scripts/analyze-apple-health-export.py",
)

USER_ID = "00000000-0000-0000-0000-000000000001"


# ---------------------------------------------------------------------------
# Minimal in-memory supabase fake
# ---------------------------------------------------------------------------


class _FakeQuery:
    """Chainable mock that records filter/select state and resolves on execute()."""

    def __init__(self, store, table):
        self._store = store
        self._table = table
        self._filters = []
        self._order = None
        self._limit = None
        self._select_cols = None
        self._upsert_payload = None
        self._upsert_conflict = None

    def select(self, cols="*"):
        self._select_cols = cols
        return self

    def eq(self, col, val):
        self._filters.append(("eq", col, val))
        return self

    def gte(self, col, val):
        self._filters.append(("gte", col, val))
        return self

    def lte(self, col, val):
        self._filters.append(("lte", col, val))
        return self

    def in_(self, col, vals):
        self._filters.append(("in", col, list(vals)))
        return self

    def contains(self, col, vals):
        self._filters.append(("contains", col, list(vals)))
        return self

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def upsert(self, payload, on_conflict=""):
        if isinstance(payload, dict):
            self._upsert_payload = [payload]
        else:
            self._upsert_payload = list(payload)
        self._upsert_conflict = on_conflict
        return self

    def execute(self):
        rows = self._store.setdefault(self._table, [])
        if self._upsert_payload is not None:
            return self._do_upsert(rows)
        return self._do_select(rows)

    def _do_upsert(self, rows):
        conflict_keys = [
            k.strip() for k in (self._upsert_conflict or "").split(",") if k.strip()
        ]
        accepted = []
        for new_row in self._upsert_payload:
            full = deepcopy(new_row)
            full.setdefault("id", str(uuid.uuid4()))
            full.setdefault("created_at", datetime.now(timezone.utc).isoformat())
            replaced = False
            if conflict_keys:
                for i, existing in enumerate(rows):
                    if all(existing.get(k) == full.get(k) for k in conflict_keys):
                        rows[i] = {
                            **existing,
                            **full,
                            "id": existing.get("id", full["id"]),
                        }
                        accepted.append(rows[i])
                        replaced = True
                        break
            if not replaced:
                rows.append(full)
                accepted.append(full)

        class _Resp:
            def __init__(self, data):
                self.data = data

        return _Resp(accepted)

    def _do_select(self, rows):
        result = list(rows)
        for op, col, val in self._filters:
            if op == "eq":
                result = [r for r in result if r.get(col) == val]
            elif op == "gte":
                result = [r for r in result if (r.get(col) or "") >= val]
            elif op == "lte":
                result = [r for r in result if (r.get(col) or "") <= val]
            elif op == "in":
                result = [r for r in result if r.get(col) in val]
            elif op == "contains":
                # JSONB array intersection — keep rows whose array contains
                # any of the requested values.
                def _arr_intersects(row_val, needles):
                    if not isinstance(row_val, list):
                        return False
                    return any(n in row_val for n in needles)
                result = [r for r in result if _arr_intersects(r.get(col), val)]
        if self._order:
            col, desc = self._order
            result.sort(key=lambda r: r.get(col) or "", reverse=desc)
        if self._limit is not None:
            result = result[: self._limit]

        class _Resp:
            def __init__(self, data):
                self.data = data

        return _Resp(result)


class _FakeSupabase:
    """The smallest surface area the recovery_service consumes."""

    def __init__(self):
        self.tables = {}

    def table(self, name):
        return _FakeQuery(self.tables, name)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------


@pytest.fixture
def fake_supabase():
    return _FakeSupabase()


@pytest.fixture
def export_payload():
    with open(FIXTURE_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def _to_rollup(raw: dict) -> WearableDailyRollup:
    return WearableDailyRollup.model_validate(raw)


# ---------------------------------------------------------------------------
# The roundtrip
# ---------------------------------------------------------------------------


def test_apple_health_export_recovery_roundtrip(export_payload, fake_supabase):
    """28-day fixture → upload → analyze last day → read today.

    The 2025-03-08~2025-04-04 fixture has rich Apple Watch sleep stages and
    HR distribution but NO HRV (the user stopped wearing the watch for
    HRV-grade tracking after May 2025; stages came from a sleep-only mode).
    The engine therefore returns insufficient_data — exactly the conservative
    behavior the spec demands. We still verify the full read/write loop works
    and the new columns flow end-to-end.
    """
    rollups_raw = export_payload["rollups"]
    assert len(rollups_raw) == 28
    as_of = date.fromisoformat(export_payload["window_end"])
    rollups = [_to_rollup(r) for r in rollups_raw]

    # 1) upsert_wearable_rollups (mirrors POST /v1/wearable/rollups)
    n = upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    assert n == 28
    stored = fake_supabase.tables["wearable_daily_metrics"]
    assert len(stored) == 28
    assert all(r["user_id"] == USER_ID for r in stored)
    assert all(r["source"] == "apple_health_export_xml" for r in stored)
    # New columns flow through (ROI #1 + #2): at least some days have stages
    # and at least some have HR percentile distribution.
    days_with_stages = sum(1 for r in stored if r.get("deep_sleep_hours") is not None)
    days_with_hr_dist = sum(1 for r in stored if r.get("hr_p50_bpm") is not None)
    assert days_with_stages > 20, f"expected stage-rich fixture, got {days_with_stages} days"
    assert days_with_hr_dist > 20, f"expected HR-distribution fixture, got {days_with_hr_dist} days"

    # 2) run_recovery_analysis (mirrors POST /v1/recovery/analyze)
    summary = run_recovery_analysis(
        user_id=USER_ID,
        as_of=as_of,
        recent_state=RecentState(fatigue=False),
        supabase=fake_supabase,
    )
    assert summary.as_of == as_of
    assert summary.rules_version.startswith("recovery-")
    # All four statuses are valid here; the fixture has stages but no HRV,
    # so the engine should choose insufficient_data per its KEY_SIGNALS gate.
    assert summary.recovery_status in (
        "strained", "balanced", "fresh", "insufficient_data"
    )
    assert summary.uncertainty_level in ("low", "medium", "high")

    # 3) fetch_today_recovery (mirrors GET /v1/recovery/today)
    fetched = fetch_today_recovery(user_id=USER_ID, supabase=fake_supabase)
    assert fetched is not None
    assert fetched.id == summary.id
    assert fetched.as_of == summary.as_of
    assert fetched.recovery_status == summary.recovery_status


def test_short_window_flags_baseline_short(export_payload, fake_supabase):
    """With <7 days of history, the engine reports insufficient_data /
    baseline_short markers — never fabricates a reading."""
    short = export_payload["rollups"][:5]
    rollups = [_to_rollup(r) for r in short]
    upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    as_of = date.fromisoformat(short[-1]["metric_date"])
    summary = run_recovery_analysis(
        user_id=USER_ID,
        as_of=as_of,
        recent_state=None,
        supabase=fake_supabase,
    )
    flagged = (
        summary.recovery_status == "insufficient_data"
        or any("baseline_short" in w for w in summary.missing_data_warnings)
    )
    assert flagged, (
        f"expected short-window to flag insufficient_data or baseline_short, "
        f"got status={summary.recovery_status} warnings={summary.missing_data_warnings}"
    )


def test_outlier_rhr_does_not_break_engine(export_payload, fake_supabase):
    """The fixture has days with HR P90 spiking >150 bpm (workout days). The
    engine's outlier guards keep the baseline clean and must not crash."""
    rollups = [_to_rollup(r) for r in export_payload["rollups"]]
    upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    # Pick the last day in the window — guaranteed to have history behind it.
    as_of = date.fromisoformat(export_payload["window_end"])
    summary = run_recovery_analysis(
        user_id=USER_ID,
        as_of=as_of,
        recent_state=None,
        supabase=fake_supabase,
    )
    assert summary.as_of == as_of
    assert summary.recovery_status in (
        "strained",
        "balanced",
        "fresh",
        "insufficient_data",
    )


def test_stage_rich_fixture_routes_deep_sleep_into_input_snapshot(
    export_payload, fake_supabase
):
    """ROI #1 plumbing: even when HRV is missing and the engine short-circuits
    to insufficient_data, the deep_sleep_hours snapshot must still appear in
    the persisted input_snapshot. That's how a future analyzer rerun (after
    HRV data resumes) will compute against the same baseline."""
    rollups = [_to_rollup(r) for r in export_payload["rollups"]]
    upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    as_of = date.fromisoformat(export_payload["window_end"])
    run_recovery_analysis(
        user_id=USER_ID, as_of=as_of, recent_state=None, supabase=fake_supabase
    )
    rs = fake_supabase.tables["recovery_summaries"]
    assert len(rs) == 1
    snapshot = rs[0]["input_snapshot"]
    metrics = snapshot["metrics"]
    # Stage + HR distribution snapshots should be carried through.
    assert "deep_sleep_hours" in metrics
    assert "rem_sleep_hours" in metrics
    assert "hr_p50_bpm" in metrics
    # Deep sleep baseline should have meaningful coverage from the fixture.
    deep = metrics["deep_sleep_hours"]
    assert deep["n_days"] >= 20


def test_recovery_summary_persists_suggested_evidence_topics(
    export_payload, fake_supabase
):
    """When the engine emits caution signals, suggested_evidence_topics flows
    through to the persisted recovery_summaries row and back out via fetch.
    Pre-seed the fake DB with synthetic baseline that triggers HRV decrease so
    a reliable topic emerges even without HRV in the fixture."""
    # Seed a 14-day baseline with normal HRV plus today's row with low HRV.
    today_iso = "2025-04-04"
    seed_rows = []
    for i in range(28, 0, -1):
        d = (date.fromisoformat(today_iso) - __import__("datetime").timedelta(days=i)).isoformat()
        seed_rows.append({
            "user_id": USER_ID, "source": "manual", "metric_date": d,
            "sleep_hours": 7.5, "resting_hr_bpm": 58, "hrv_sdnn_ms": 60,
            "deep_sleep_hours": None, "rem_sleep_hours": None, "core_sleep_hours": None,
            "respiration_rate": None, "training_load_7d": None,
            "hr_p10_bpm": None, "hr_p50_bpm": None, "hr_p90_bpm": None,
            "workouts_summary": {"count": 0, "total_minutes": 0, "intensity_proxy": 0},
        })
    seed_rows.append({
        "user_id": USER_ID, "source": "manual", "metric_date": today_iso,
        "sleep_hours": 7.5, "resting_hr_bpm": 58,
        "hrv_sdnn_ms": 35,  # significantly below baseline P25 → HRV_HIGHLY_DECREASED
        "deep_sleep_hours": None, "rem_sleep_hours": None, "core_sleep_hours": None,
        "respiration_rate": None, "training_load_7d": None,
        "hr_p10_bpm": None, "hr_p50_bpm": None, "hr_p90_bpm": None,
        "workouts_summary": {"count": 0, "total_minutes": 0, "intensity_proxy": 0},
    })
    fake_supabase.tables["wearable_daily_metrics"] = seed_rows

    summary = run_recovery_analysis(
        user_id=USER_ID, as_of=date.fromisoformat(today_iso),
        recent_state=None, supabase=fake_supabase,
    )
    # HRV_HIGHLY_DECREASED → "low_hrv" topic
    assert "low_hrv" in summary.suggested_evidence_topics

    # Persistence: read back from the fake DB.
    persisted = fake_supabase.tables["recovery_summaries"][0]
    assert "low_hrv" in persisted["suggested_evidence_topics"]

    # Fetch round-trip preserves the field.
    fetched = fetch_today_recovery(user_id=USER_ID, supabase=fake_supabase)
    assert fetched is not None
    assert "low_hrv" in fetched.suggested_evidence_topics


def test_today_endpoint_eagerly_resolves_evidence_cards(
    export_payload, fake_supabase
):
    """The /v1/recovery/today path resolves suggested topics → evidence cards
    in the same response. Seed the fake DB with one reviewed card; verify it
    surfaces, and verify a topic with no reviewed content yields no card."""
    from app.services.recovery_service import fetch_evidence_for_summary
    from app.recovery.models import RecoveryAnalyzerOutput

    # Build a synthetic RecoverySummary-shaped object with evidence topics set.
    from app.schemas.recovery import RecoverySummary
    fake_supabase.tables["evidence_cards"] = [
        {
            "id": "card-low-hrv-1",
            "topic": "low_hrv",
            "review_status": "reviewed",
            "claim": "HRV가 평소보다 낮을 때는 회복이 부족할 수 있습니다.",
            "evidence_level": "moderate",
            "source_type": "expert_summary",
            "supplement_note": None,
            "related_metrics": ["hrv_sdnn_ms"],
            "recommended_response": ["review_sleep"],
        },
        {
            "id": "card-low-hrv-2",
            "topic": "low_hrv",
            "review_status": "draft",  # NOT reviewed — must be filtered
            "claim": "draft card — should never surface.",
            "evidence_level": "low",
            "source_type": "expert_summary",
            "supplement_note": None,
            "related_metrics": ["hrv_sdnn_ms"],
            "recommended_response": [],
        },
    ]

    summary = RecoverySummary(
        id="dummy-id", user_id=USER_ID, as_of=date(2025, 4, 4),
        recovery_status="balanced", uncertainty_level="medium",
        caution_signals=[], suggested_focus_areas=[],
        subjective_state_alignment="neutral", missing_data_warnings=[],
        suggested_evidence_topics=["low_hrv", "topic_no_content_yet"],
        rules_version="recovery-1.1.0",
        created_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc),
    )

    cards = fetch_evidence_for_summary(summary=summary, supabase=fake_supabase)
    # Only the reviewed card; draft is filtered; missing-content topic returns nothing.
    assert len(cards) == 1
    assert cards[0]["id"] == "card-low-hrv-1"
    assert cards[0]["topic"] == "low_hrv"


def test_stack_insights_match_supplement_to_topic(fake_supabase):
    """When the engine emits magnesium_and_sleep AND the user has magnesium
    in their stack, find_stack_insights_for_summary surfaces a join row.

    The match is keyword-based (KR + EN) so '마그네슘 글리시네이트' and
    'Magnesium Glycinate' both fire. Topics with no keyword mapping
    (alcohol_and_hrv) never produce an insight."""
    from datetime import datetime, timezone
    from app.schemas.recovery import RecoverySummary
    from app.services.recovery_service import find_stack_insights_for_summary

    # Seed: user has magnesium glycinate + omega-3 + alcohol_log (alcohol
    # isn't a stack item, but we make sure the matcher doesn't latch onto
    # an unrelated supplement). Use Korean and English names to exercise both.
    fake_supabase.tables["supplement_logs"] = [
        {
            "id": "log-mag",
            "user_id": USER_ID,
            "name": "Magnesium Glycinate 200mg",
            "nutrient_entries": [
                {"id": "ne-mag-1", "name": "마그네슘 글리시네이트", "quantity": 200, "unit": "mg", "catalog_id": None},
            ],
        },
        {
            "id": "log-omega",
            "user_id": USER_ID,
            "name": "Omega-3 EPA/DHA",
            "nutrient_entries": [
                {"id": "ne-omega-1", "name": "Omega-3 EPA", "quantity": 1000, "unit": "mg", "catalog_id": None},
            ],
        },
    ]
    summary = RecoverySummary(
        id="rs1", user_id=USER_ID, as_of=date(2025, 4, 4),
        recovery_status="strained", uncertainty_level="medium",
        caution_signals=[], suggested_focus_areas=[],
        subjective_state_alignment="neutral", missing_data_warnings=[],
        suggested_evidence_topics=["low_hrv", "magnesium_and_sleep", "alcohol_and_sleep"],
        rules_version="recovery-1.1.0",
        created_at=datetime.now(timezone.utc),
    )
    cards = [
        {"id": "card-mag", "topic": "magnesium_and_sleep",
         "claim": "Magnesium 200-400mg may improve deep sleep duration."},
    ]
    insights = find_stack_insights_for_summary(
        user_id=USER_ID, summary=summary, evidence_cards=cards, supabase=fake_supabase
    )
    assert len(insights) == 1
    insight = insights[0]
    assert insight.topic == "magnesium_and_sleep"
    assert insight.supplement_log_id == "log-mag"
    assert insight.matched_nutrient_name == "마그네슘 글리시네이트"
    assert insight.current_quantity == 200
    assert insight.current_unit == "mg"
    assert insight.evidence_card_id == "card-mag"
    assert insight.evidence_claim is not None and "deep sleep" in insight.evidence_claim


def test_stack_insights_returns_empty_when_no_supplement_relevant_topics(fake_supabase):
    """All emitted topics are exposure-driven (alcohol/stress) — no stack
    insights should be produced even though the user has supplements."""
    from datetime import datetime, timezone
    from app.schemas.recovery import RecoverySummary
    from app.services.recovery_service import find_stack_insights_for_summary

    fake_supabase.tables["supplement_logs"] = [
        {"id": "log-1", "user_id": USER_ID, "name": "Magnesium",
         "nutrient_entries": [{"id": "ne-1", "name": "마그네슘", "quantity": 200, "unit": "mg"}]},
    ]
    summary = RecoverySummary(
        id="rs2", user_id=USER_ID, as_of=date(2025, 4, 4),
        recovery_status="balanced", uncertainty_level="medium",
        caution_signals=[], suggested_focus_areas=[],
        subjective_state_alignment="neutral", missing_data_warnings=[],
        suggested_evidence_topics=["alcohol_and_hrv", "stress_and_hrv"],
        rules_version="recovery-1.1.0",
        created_at=datetime.now(timezone.utc),
    )
    insights = find_stack_insights_for_summary(
        user_id=USER_ID, summary=summary, evidence_cards=[], supabase=fake_supabase
    )
    assert insights == []


def test_stack_insights_returns_empty_when_no_keyword_match(fake_supabase):
    """User has supplements but none of them keyword-match the active topic.
    Result must be empty — never a fabricated link."""
    from datetime import datetime, timezone
    from app.schemas.recovery import RecoverySummary
    from app.services.recovery_service import find_stack_insights_for_summary

    fake_supabase.tables["supplement_logs"] = [
        {"id": "log-1", "user_id": USER_ID, "name": "Vitamin C 500mg",
         "nutrient_entries": [{"id": "ne-1", "name": "비타민 C", "quantity": 500, "unit": "mg"}]},
    ]
    summary = RecoverySummary(
        id="rs3", user_id=USER_ID, as_of=date(2025, 4, 4),
        recovery_status="balanced", uncertainty_level="medium",
        caution_signals=[], suggested_focus_areas=[],
        subjective_state_alignment="neutral", missing_data_warnings=[],
        suggested_evidence_topics=["magnesium_and_sleep"],
        rules_version="recovery-1.1.0",
        created_at=datetime.now(timezone.utc),
    )
    insights = find_stack_insights_for_summary(
        user_id=USER_ID, summary=summary, evidence_cards=[], supabase=fake_supabase
    )
    assert insights == []


def test_stack_insights_fires_without_evidence_card(fake_supabase):
    """When the topic has no reviewed evidence card yet, the stack insight
    still surfaces — just without evidence_card_id / evidence_claim. This
    decouples content (cards) from product mechanics (stack matching)."""
    from datetime import datetime, timezone
    from app.schemas.recovery import RecoverySummary
    from app.services.recovery_service import find_stack_insights_for_summary

    fake_supabase.tables["supplement_logs"] = [
        {"id": "log-1", "user_id": USER_ID, "name": "Iron 18mg",
         "nutrient_entries": [{"id": "ne-1", "name": "철분", "quantity": 18, "unit": "mg"}]},
    ]
    summary = RecoverySummary(
        id="rs4", user_id=USER_ID, as_of=date(2025, 4, 4),
        recovery_status="balanced", uncertainty_level="medium",
        caution_signals=[], suggested_focus_areas=[],
        subjective_state_alignment="neutral", missing_data_warnings=[],
        suggested_evidence_topics=["iron_and_endurance"],
        rules_version="recovery-1.1.0",
        created_at=datetime.now(timezone.utc),
    )
    insights = find_stack_insights_for_summary(
        user_id=USER_ID, summary=summary, evidence_cards=[], supabase=fake_supabase
    )
    assert len(insights) == 1
    assert insights[0].topic == "iron_and_endurance"
    assert insights[0].matched_nutrient_name == "철분"
    assert insights[0].evidence_card_id is None
    assert insights[0].evidence_claim is None


def test_idempotent_upsert(export_payload, fake_supabase):
    """Re-uploading the same rollups must not duplicate rows; the second call
    upserts on (user_id, source, metric_date)."""
    rollups = [_to_rollup(r) for r in export_payload["rollups"]]
    upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    assert len(fake_supabase.tables["wearable_daily_metrics"]) == 28


# ---------------------------------------------------------------------------
# Full-export multi-year analyzer test.
#
# Loads `apple-health-export-FULL.json` (~2,600 days / 7+ years) and runs the
# recovery analyzer on several sample dates spread across the history. The
# test proves:
#   1. The schema + service layer scales to thousands of rollups without
#      blowing up the fake_supabase (just a correctness check; the real
#      Postgres handles 2.5k rows trivially).
#   2. The analyzer's 28-day baseline window finds enough history to NOT
#      return insufficient_data on dates where the user clearly wore the
#      watch (e.g. 2022-10 / 2023-02).
#   3. Gap days (the user didn't sync) gracefully fall back to
#      insufficient_data without crashing.
#
# Skipped when the full fixture is absent — same pattern as the 28-day path.
# ---------------------------------------------------------------------------


@pytest.fixture
def full_export_payload():
    if not FULL_FIXTURE_PATH.exists():
        pytest.skip(
            f"full fixture not at {FULL_FIXTURE_PATH}; "
            f"run analyze-apple-health-export.py --full to generate it"
        )
    with open(FULL_FIXTURE_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def test_full_export_seeds_and_analyzer_runs_across_history(
    full_export_payload, fake_supabase
):
    rollups = [_to_rollup(r) for r in full_export_payload["rollups"]]
    n = upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    # Sanity: every day in the dump persisted.
    assert n == len(rollups)
    assert len(fake_supabase.tables["wearable_daily_metrics"]) == len(rollups)

    # Pick five sample dates across the history. Mix of "clearly active" days
    # (where HRV + sleep should both be present in the 28-day window) and
    # gap days (likely insufficient_data). The test does NOT assert exact
    # statuses — fixture content varies by user — only that the analyzer
    # runs to completion and the resulting summary has the v1.1.0 shape.
    sample_dates = [
        date(2022, 11, 7),   # known HRV-rich window
        date(2023, 6, 1),
        date(2024, 1, 15),
        date(2025, 3, 30),   # known stage-rich window
        date(2026, 4, 1),
    ]
    for as_of in sample_dates:
        summary = run_recovery_analysis(
            user_id=USER_ID, as_of=as_of, recent_state=None, supabase=fake_supabase
        )
        assert summary.as_of == as_of
        assert summary.rules_version.startswith("recovery-")
        assert summary.recovery_status in (
            "strained", "balanced", "fresh", "insufficient_data",
        )
        # The new v1.1.0 field is populated (may be empty list when status
        # is fresh / insufficient_data — that's fine).
        assert isinstance(summary.suggested_evidence_topics, list)

    # At least ONE sample date should NOT have landed at insufficient_data,
    # since the fixture covers years of dense data — if every sample fails
    # we likely broke the analyzer or the fixture loader.
    statuses = []
    for as_of in sample_dates:
        s = run_recovery_analysis(
            user_id=USER_ID, as_of=as_of, recent_state=None, supabase=fake_supabase
        )
        statuses.append(s.recovery_status)
    assert any(s != "insufficient_data" for s in statuses), (
        f"every sample was insufficient_data — analyzer / fixture sanity failed: {statuses}"
    )
