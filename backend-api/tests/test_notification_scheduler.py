"""
Tests for app.services.notification_scheduler.

Coverage targets:
  - quiet-hours filter: simple window, wraps-midnight window, empty window,
    unknown timezone, missing fields.
  - per-trigger scans: daily reminder (prefs row only), sync_status
    (stale last_synced_at, no-sync-ever-but-old connection), caution_alert
    (3-in-a-row strained streak ending today; gap aborts; non-strained aborts).
  - run_scheduler: respects topic opt-out, respects quiet hours, aggregates
    counts across topics, calls send_to_user with the right payload.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any
from unittest.mock import MagicMock

import pytest

from app.services import notification_scheduler as ns


UID1 = "00000000-0000-0000-0000-000000000001"
UID2 = "00000000-0000-0000-0000-000000000002"
UID3 = "00000000-0000-0000-0000-000000000003"


# ─── quiet-hours filter ──────────────────────────────────────────────────────


class TestQuietHours:
    def _at_utc(self, hour: int, minute: int = 0) -> datetime:
        return datetime(2026, 5, 13, hour, minute, tzinfo=timezone.utc)

    def test_returns_false_when_unset(self):
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(12),
            start=None,
            end=None,
            tz_name="Asia/Seoul",
        ) is False

    def test_simple_window(self):
        # 13:00 UTC = 22:00 KST (KST = UTC+9). Window 21:00-23:00 → inside.
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(13),
            start=time(21, 0),
            end=time(23, 0),
            tz_name="Asia/Seoul",
        ) is True

    def test_simple_window_outside(self):
        # 13:00 UTC = 22:00 KST. Window 23:00-23:30 → outside.
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(13),
            start=time(23, 0),
            end=time(23, 30),
            tz_name="Asia/Seoul",
        ) is False

    def test_wraps_midnight_inside_early_morning(self):
        # 21:00 UTC = 06:00 KST next day. Window 22:00-07:00 wraps midnight,
        # so 06:00 is inside.
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(21),
            start=time(22, 0),
            end=time(7, 0),
            tz_name="Asia/Seoul",
        ) is True

    def test_wraps_midnight_inside_late_night(self):
        # 14:00 UTC = 23:00 KST. Window 22:00-07:00 → inside.
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(14),
            start=time(22, 0),
            end=time(7, 0),
            tz_name="Asia/Seoul",
        ) is True

    def test_wraps_midnight_outside(self):
        # 03:00 UTC = 12:00 KST. Window 22:00-07:00 → outside.
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(3),
            start=time(22, 0),
            end=time(7, 0),
            tz_name="Asia/Seoul",
        ) is False

    def test_empty_window_start_equals_end(self):
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(13),
            start=time(8, 0),
            end=time(8, 0),
            tz_name="Asia/Seoul",
        ) is False

    def test_unknown_timezone_falls_back_to_utc(self):
        # Treat as UTC: 22:00 UTC inside 22:00-23:00 window.
        assert ns._is_in_quiet_hours(
            as_of_utc=self._at_utc(22),
            start=time(22, 0),
            end=time(23, 0),
            tz_name="Atlantis/Sunken",
        ) is True


# ─── _parse_time ─────────────────────────────────────────────────────────────


class TestParseTime:
    def test_none_returns_none(self):
        assert ns._parse_time(None) is None

    def test_time_passthrough(self):
        assert ns._parse_time(time(22, 0)) == time(22, 0)

    def test_iso_string(self):
        assert ns._parse_time("22:00:00") == time(22, 0)

    def test_invalid_string_returns_none(self):
        assert ns._parse_time("nope") is None


# ─── Supabase stub plumbing ──────────────────────────────────────────────────


class _Stub:
    """
    Minimal fluent stub mimicking the supabase-py `table(...).select(...)`
    chain we actually use. Each `.method()` returns `self`; `.execute()`
    returns an object with `.data`. Test cases pre-program `.data` per table
    via `stub.set("table", rows)`.
    """

    def __init__(self) -> None:
        self._tables: dict[str, list[dict[str, Any]]] = {}
        self._current: str | None = None

    def set(self, table: str, rows: list[dict[str, Any]]) -> None:
        self._tables[table] = rows

    def table(self, name: str) -> "_Stub":
        self._current = name
        return self

    # All filter / select / order calls are no-ops at this level — the test
    # cases pre-shape rows for the target table.
    def select(self, *_a, **_kw): return self
    def eq(self, *_a, **_kw): return self
    def gte(self, *_a, **_kw): return self
    def lte(self, *_a, **_kw): return self
    def order(self, *_a, **_kw): return self
    def in_(self, *_a, **_kw): return self
    def limit(self, *_a, **_kw): return self

    def execute(self):
        rows = self._tables.get(self._current or "", [])
        resp = MagicMock()
        resp.data = rows
        return resp


# ─── triggers ────────────────────────────────────────────────────────────────


class TestDailyIntakeReminderScan:
    def test_pulls_users_with_topic_enabled(self):
        stub = _Stub()
        stub.set("notification_preferences", [
            {"user_id": UID1},
            {"user_id": UID2},
        ])
        cands = ns._scan_daily_intake_reminder(stub, datetime.now(timezone.utc))
        assert [c.user_id for c in cands] == [UID1, UID2]
        assert cands[0].data["topic"] == "daily_intake_reminder"
        # Korean copy — sanity that we didn't leak an English template.
        assert "보충제" in cands[0].title


class TestSyncStatusScan:
    def _conn(self, user_id: str, *, last_synced: str | None, created: str) -> dict:
        return {"user_id": user_id, "last_synced_at": last_synced, "created_at": created}

    def test_pulls_users_whose_last_sync_is_older_than_window(self):
        stub = _Stub()
        as_of = datetime(2026, 5, 13, 12, 0, tzinfo=timezone.utc)
        # cutoff = 2026-05-12 12:00 UTC
        stub.set("wearable_connections", [
            # stale — last_synced 26h ago
            self._conn(UID1, last_synced="2026-05-12T09:00:00+00:00", created="2026-05-01T00:00:00+00:00"),
            # fresh — synced 1h ago
            self._conn(UID2, last_synced="2026-05-13T11:00:00+00:00", created="2026-05-01T00:00:00+00:00"),
            # never synced AND connection old → stale
            self._conn(UID3, last_synced=None, created="2026-05-01T00:00:00+00:00"),
        ])
        cands = ns._scan_sync_status(stub, as_of)
        assert sorted(c.user_id for c in cands) == sorted([UID1, UID3])

    def test_skips_brand_new_unsynced_connection(self):
        stub = _Stub()
        as_of = datetime(2026, 5, 13, 12, 0, tzinfo=timezone.utc)
        # created 1h ago, no sync yet — well inside the grace window.
        stub.set("wearable_connections", [
            self._conn(UID1, last_synced=None, created="2026-05-13T11:00:00+00:00"),
        ])
        cands = ns._scan_sync_status(stub, as_of)
        assert cands == []


class TestCautionAlertScan:
    def _summary(self, user_id: str, as_of: date, status: str) -> dict:
        return {"user_id": user_id, "as_of": as_of.isoformat(), "recovery_status": status}

    def test_three_consecutive_strained_qualifies(self):
        stub = _Stub()
        today = date(2026, 5, 13)
        as_of_utc = datetime(2026, 5, 13, 23, 0, tzinfo=timezone.utc)
        stub.set("recovery_summaries", [
            self._summary(UID1, today, "strained"),
            self._summary(UID1, today - timedelta(days=1), "strained"),
            self._summary(UID1, today - timedelta(days=2), "strained"),
            self._summary(UID1, today - timedelta(days=3), "balanced"),
        ])
        cands = ns._scan_caution_alert(stub, as_of_utc)
        assert [c.user_id for c in cands] == [UID1]
        assert cands[0].data["topic"] == "caution_alert"

    def test_non_strained_in_streak_aborts(self):
        stub = _Stub()
        today = date(2026, 5, 13)
        as_of_utc = datetime(2026, 5, 13, 23, 0, tzinfo=timezone.utc)
        stub.set("recovery_summaries", [
            self._summary(UID1, today, "strained"),
            self._summary(UID1, today - timedelta(days=1), "balanced"),
            self._summary(UID1, today - timedelta(days=2), "strained"),
        ])
        cands = ns._scan_caution_alert(stub, as_of_utc)
        assert cands == []

    def test_gap_in_days_aborts(self):
        stub = _Stub()
        today = date(2026, 5, 13)
        as_of_utc = datetime(2026, 5, 13, 23, 0, tzinfo=timezone.utc)
        # missing day-1.
        stub.set("recovery_summaries", [
            self._summary(UID1, today, "strained"),
            self._summary(UID1, today - timedelta(days=2), "strained"),
            self._summary(UID1, today - timedelta(days=3), "strained"),
        ])
        cands = ns._scan_caution_alert(stub, as_of_utc)
        assert cands == []

    def test_today_missing_means_no_fire(self):
        # If we don't have today's summary, the streak doesn't end "now."
        stub = _Stub()
        today = date(2026, 5, 13)
        as_of_utc = datetime(2026, 5, 13, 23, 0, tzinfo=timezone.utc)
        stub.set("recovery_summaries", [
            self._summary(UID1, today - timedelta(days=1), "strained"),
            self._summary(UID1, today - timedelta(days=2), "strained"),
            self._summary(UID1, today - timedelta(days=3), "strained"),
        ])
        cands = ns._scan_caution_alert(stub, as_of_utc)
        assert cands == []


# ─── run_scheduler ───────────────────────────────────────────────────────────


class TestRunScheduler:
    def _wire_send(self, monkeypatch, *, sent=1, failed=0):
        calls: list[dict[str, Any]] = []

        def fake_send(**kw):
            calls.append(kw)
            return {"sent": sent, "failed": failed, "failures": []}

        monkeypatch.setattr(ns, "send_to_user", fake_send)
        return calls

    def test_unknown_topic_raises(self):
        stub = _Stub()
        with pytest.raises(ValueError):
            ns.run_scheduler(supabase=stub, topics=["does_not_exist"])

    def test_skips_user_with_topic_disabled(self, monkeypatch):
        stub = _Stub()
        # Daily reminder topic scan returns UID1.
        stub.set("notification_preferences", [{"user_id": UID1}])
        # Note: _load_preferences_index also queries notification_preferences.
        # The stub returns the same rows; but pref row says daily disabled.
        # Override: re-shape after the trigger call by adding a different
        # row for the index path. Since _Stub.table('x') returns the same
        # set, give the row both the user_id and the disabled flag — the
        # trigger _scan does `eq('daily_intake_reminder', True)` but our
        # stub ignores filters, so we *seed* the scan to find UID1 and the
        # bulk-load to see daily_intake_reminder=False.
        stub.set("notification_preferences", [
            {"user_id": UID1, "daily_intake_reminder": False,
             "quiet_hours_start": None, "quiet_hours_end": None,
             "quiet_hours_timezone": "Asia/Seoul"},
        ])
        calls = self._wire_send(monkeypatch)
        result = ns.run_scheduler(
            supabase=stub,
            as_of_utc=datetime(2026, 5, 13, 0, 0, tzinfo=timezone.utc),
            topics=["daily_intake_reminder"],
        )
        # Candidate was scanned, but the pref row gates it out.
        assert result["daily_intake_reminder"]["scanned"] == 1
        assert result["daily_intake_reminder"]["skipped_disabled"] == 1
        assert result["daily_intake_reminder"]["sent"] == 0
        assert calls == []

    def test_skips_user_in_quiet_hours(self, monkeypatch):
        stub = _Stub()
        stub.set("notification_preferences", [
            {"user_id": UID1, "daily_intake_reminder": True,
             "quiet_hours_start": "22:00:00", "quiet_hours_end": "07:00:00",
             "quiet_hours_timezone": "Asia/Seoul"},
        ])
        calls = self._wire_send(monkeypatch)
        # 14:00 UTC = 23:00 KST → inside quiet window.
        result = ns.run_scheduler(
            supabase=stub,
            as_of_utc=datetime(2026, 5, 13, 14, 0, tzinfo=timezone.utc),
            topics=["daily_intake_reminder"],
        )
        assert result["daily_intake_reminder"]["scanned"] == 1
        assert result["daily_intake_reminder"]["skipped_quiet"] == 1
        assert result["daily_intake_reminder"]["sent"] == 0
        assert calls == []

    def test_eligible_user_gets_sent(self, monkeypatch):
        stub = _Stub()
        stub.set("notification_preferences", [
            {"user_id": UID1, "daily_intake_reminder": True,
             "quiet_hours_start": None, "quiet_hours_end": None,
             "quiet_hours_timezone": "Asia/Seoul"},
        ])
        calls = self._wire_send(monkeypatch, sent=1)
        result = ns.run_scheduler(
            supabase=stub,
            as_of_utc=datetime(2026, 5, 13, 0, 0, tzinfo=timezone.utc),
            topics=["daily_intake_reminder"],
        )
        assert result["daily_intake_reminder"]["eligible"] == 1
        assert result["daily_intake_reminder"]["sent"] == 1
        assert result["daily_intake_reminder"]["failed"] == 0
        assert len(calls) == 1
        assert calls[0]["user_id"] == UID1
        assert calls[0]["data"]["topic"] == "daily_intake_reminder"

    def test_aggregates_failed_count(self, monkeypatch):
        stub = _Stub()
        stub.set("notification_preferences", [
            {"user_id": UID1, "daily_intake_reminder": True,
             "quiet_hours_start": None, "quiet_hours_end": None,
             "quiet_hours_timezone": "Asia/Seoul"},
        ])
        self._wire_send(monkeypatch, sent=0, failed=2)
        result = ns.run_scheduler(
            supabase=stub,
            as_of_utc=datetime(2026, 5, 13, 0, 0, tzinfo=timezone.utc),
            topics=["daily_intake_reminder"],
        )
        assert result["daily_intake_reminder"]["sent"] == 0
        assert result["daily_intake_reminder"]["failed"] == 2

    def test_result_carries_as_of(self, monkeypatch):
        stub = _Stub()
        stub.set("notification_preferences", [])
        self._wire_send(monkeypatch)
        as_of = datetime(2026, 5, 13, 0, 0, tzinfo=timezone.utc)
        result = ns.run_scheduler(supabase=stub, as_of_utc=as_of,
                                  topics=["daily_intake_reminder"])
        assert result["as_of_utc"] == as_of.isoformat()

    def test_default_runs_all_known_topics(self, monkeypatch):
        # When topics is None we run every key in TRIGGERS. We just want to
        # confirm the result dict carries every topic with zero candidates.
        stub = _Stub()
        # All scans look at different tables; with no rows seeded they
        # produce empty candidate lists.
        self._wire_send(monkeypatch)
        result = ns.run_scheduler(
            supabase=stub,
            as_of_utc=datetime(2026, 5, 13, 0, 0, tzinfo=timezone.utc),
        )
        for topic in ns.TRIGGERS:
            assert topic in result
            assert result[topic]["scanned"] == 0
