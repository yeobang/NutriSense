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


FIXTURE_PATH = (
    Path(__file__).parent.parent.parent
    / "nutriSenseApp"
    / "__tests__"
    / "fixtures"
    / "apple-health-export-28d.json"
)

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
    """28-day fixture → upload → analyze last day → read today."""
    rollups_raw = export_payload["rollups"]
    assert len(rollups_raw) == 28
    as_of = date.fromisoformat(export_payload["window_end"])  # 2022-11-07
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
    # Source string flows through untouched
    assert all(r["source"] == "apple_health_export_xml" for r in stored)

    # 2) run_recovery_analysis (mirrors POST /v1/recovery/analyze)
    summary = run_recovery_analysis(
        user_id=USER_ID,
        as_of=as_of,
        recent_state=RecentState(fatigue=False),
        supabase=fake_supabase,
    )
    assert summary.as_of == as_of
    assert summary.rules_version.startswith("recovery-")
    # Engine should produce a real status — 24 days of HRV + sleep coverage
    # is well above MIN_BASELINE_DAYS=7.
    assert summary.recovery_status in ("strained", "balanced", "fresh")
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
    """The fixture has an outlier RHR=106 on 2022-11-05 (out of the 30-120
    guard — kept in this case, but if higher would be dropped). The engine
    must complete cleanly regardless of where today's value lands."""
    rollups = [_to_rollup(r) for r in export_payload["rollups"]]
    upsert_wearable_rollups(
        user_id=USER_ID,
        source="apple_health_export_xml",
        rollups=rollups,
        supabase=fake_supabase,
    )
    summary = run_recovery_analysis(
        user_id=USER_ID,
        as_of=date(2022, 11, 5),
        recent_state=None,
        supabase=fake_supabase,
    )
    assert summary.as_of == date(2022, 11, 5)
    # 11-05 is missing HRV+sleep, so insufficient_data is a real possibility;
    # any of the four valid statuses is acceptable. What matters is no crash.
    assert summary.recovery_status in (
        "strained",
        "balanced",
        "fresh",
        "insufficient_data",
    )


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
