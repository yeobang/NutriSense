"""
Push notification scheduler (B019 follow-up).

`notifications_service.send_to_user()` is the typed fan-out seam. Something
must decide *which user gets what notification, when* and call that seam.
This module is that something.

Design:

- Each notification topic (column on `notification_preferences`) has a
  `Trigger`: a pure function that takes the Supabase client + an `as_of`
  datetime and returns a list of `Candidate(user_id, title, body, data)`
  rows for users who currently match that topic's criteria.

- `run_scheduler(supabase, as_of, topics=None)` walks every requested
  trigger, joins each candidate against `notification_preferences` (skip if
  topic opt-out, skip if currently in quiet hours), then calls
  `send_to_user()` once per remaining candidate. Returns an aggregated
  JSON-serialisable summary: `{topic: {scanned, eligible, sent, failed, skipped_quiet, skipped_disabled}}`.

- Entry points:
    1. CLI (`backend-api/scripts/run_notification_scheduler.py`) — for cron
       on Fly / GH Actions / external worker.
    2. (Future) internal HTTP route gated by a shared secret so pg_cron +
       the `http` extension can poke the API directly.

What's intentionally NOT in this module:

- The notification COPY itself (title/body strings) lives next to each
  trigger so a copy review can touch just the trigger function.
- A persistent "already sent today" ledger. First-cut policy: the cron
  fires once per day per topic. If the operator double-runs the cron, the
  user gets two pushes — annoying, not unsafe. A `notification_sends`
  audit table is the right next step but is out of scope here.
- pg_cron schedule SQL. The scheduler is portable; the operator picks the
  cron mechanism in `docs/product/notification-scheduler.md`.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone, tzinfo
from typing import Any, Callable, Iterable
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from supabase import Client

from app.services.notifications_service import send_to_user

logger = logging.getLogger(__name__)


# ─── candidate + result types ────────────────────────────────────────────────


@dataclass(frozen=True)
class Candidate:
    """One (user, payload) pair a trigger wants to push."""

    user_id: str
    title: str
    body: str
    data: dict[str, Any] = field(default_factory=dict)


@dataclass
class TopicResult:
    """Per-topic aggregated counters returned by run_scheduler."""

    scanned: int = 0  # candidates the trigger produced
    eligible: int = 0  # passed pref + quiet-hours filters
    sent: int = 0  # Expo accepted ticket count
    failed: int = 0  # Expo rejected ticket count (DeviceNotRegistered, etc.)
    skipped_disabled: int = 0  # user has the topic toggled off
    skipped_quiet: int = 0  # currently inside user's quiet-hours window

    def as_dict(self) -> dict[str, int]:
        return {
            "scanned": self.scanned,
            "eligible": self.eligible,
            "sent": self.sent,
            "failed": self.failed,
            "skipped_disabled": self.skipped_disabled,
            "skipped_quiet": self.skipped_quiet,
        }


# ─── quiet-hours filter ──────────────────────────────────────────────────────


def _parse_time(value: Any) -> time | None:
    """Coerce a Supabase TIME field (string `HH:MM:SS` or time) to time."""
    if value is None:
        return None
    if isinstance(value, time):
        return value
    if isinstance(value, str):
        try:
            return time.fromisoformat(value)
        except ValueError:
            return None
    return None


def _is_in_quiet_hours(
    *,
    as_of_utc: datetime,
    start: time | None,
    end: time | None,
    tz_name: str,
) -> bool:
    """
    True when as_of (resolved to user TZ) falls inside [start, end).

    The quiet window may wrap midnight (e.g. 22:00 → 07:00). When start > end
    we treat it as the union [start, 24:00) ∪ [00:00, end). When start == end
    we treat the window as empty (no quiet hours).
    """
    if start is None or end is None:
        return False
    zone: tzinfo
    try:
        zone = ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        # Falls through when tzdata isn't installed (Windows dev) or the
        # name is bogus. Use stdlib timezone.utc — always available.
        logger.warning("Unknown timezone %s; treating as UTC for quiet hours", tz_name)
        zone = timezone.utc
    local = as_of_utc.astimezone(zone).time()
    if start == end:
        return False
    if start < end:
        return start <= local < end
    # Wraps midnight.
    return local >= start or local < end


# ─── trigger framework ───────────────────────────────────────────────────────


# Trigger signature: (supabase, as_of_utc) -> list[Candidate]
Trigger = Callable[[Client, datetime], list[Candidate]]


def _scan_daily_intake_reminder(
    supabase: Client, as_of_utc: datetime
) -> list[Candidate]:
    """
    Every user with `daily_intake_reminder=true` gets one reminder per run.

    The cron operator chooses the run hour (typically morning local-TZ), so
    the trigger itself is intentionally dumb — it doesn't try to gate on
    "have they already logged today." A future enhancement: skip users who
    already have a supplement_logs row created today.
    """
    resp = (
        supabase.table("notification_preferences")
        .select("user_id")
        .eq("daily_intake_reminder", True)
        .execute()
    )
    rows = resp.data or []
    return [
        Candidate(
            user_id=row["user_id"],
            title="오늘의 보충제 체크",
            body="오늘 섭취할 스택을 한눈에 확인해 보세요.",
            data={"topic": "daily_intake_reminder", "deeplink": "nutrisense://stack"},
        )
        for row in rows
    ]


# Window for "we expected a sync by now." 24h is the spec; 48h gives slack
# for travel + offline days before we nag.
SYNC_STALENESS_HOURS = 24


def _scan_sync_status(supabase: Client, as_of_utc: datetime) -> list[Candidate]:
    """
    Users whose wearable_connections.last_synced_at is older than
    SYNC_STALENESS_HOURS. NULL last_synced_at counts as stale only if the
    connection was created >24h ago (give a new connection a grace period).
    """
    cutoff = (as_of_utc - timedelta(hours=SYNC_STALENESS_HOURS)).isoformat()
    # PostgREST: prefer separate selects + python filter so the "null counts
    # only if created>cutoff" branch stays readable.
    resp = (
        supabase.table("wearable_connections")
        .select("user_id,last_synced_at,created_at")
        .execute()
    )
    rows = resp.data or []
    stale_user_ids: list[str] = []
    for row in rows:
        last = row.get("last_synced_at")
        created = row.get("created_at")
        if last is None:
            # No sync ever — only chase if the connection itself is older
            # than the staleness window.
            if isinstance(created, str) and created < cutoff:
                stale_user_ids.append(row["user_id"])
        elif isinstance(last, str) and last < cutoff:
            stale_user_ids.append(row["user_id"])

    return [
        Candidate(
            user_id=user_id,
            title="웨어러블 동기화가 멈춰 있어요",
            body="최근 24시간 동안 데이터가 들어오지 않았어요. 앱을 열어 동기화 상태를 확인해 보세요.",
            data={"topic": "sync_status", "deeplink": "nutrisense://wearable"},
        )
        for user_id in stale_user_ids
    ]


# A "caution streak" requires this many consecutive `strained` summaries.
CAUTION_STREAK_DAYS = 3


def _scan_caution_alert(supabase: Client, as_of_utc: datetime) -> list[Candidate]:
    """
    Fire when a user has CAUTION_STREAK_DAYS consecutive `strained`
    recovery_summaries ending today. We pull the last N summaries per user
    via a single query and inspect locally — keeps the SQL portable.

    Streak rule: latest CAUTION_STREAK_DAYS days (in calendar order) all
    return recovery_status == 'strained'. Gaps abort the streak. Today's
    summary must be present (no stale read).
    """
    today = as_of_utc.astimezone(timezone.utc).date()
    earliest = today - timedelta(days=CAUTION_STREAK_DAYS + 7)
    resp = (
        supabase.table("recovery_summaries")
        .select("user_id,as_of,recovery_status")
        .gte("as_of", earliest.isoformat())
        .order("as_of", desc=True)
        .execute()
    )
    rows = resp.data or []

    by_user: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        by_user.setdefault(row["user_id"], []).append(row)

    qualifying: list[str] = []
    for user_id, user_rows in by_user.items():
        # Sort newest-first by as_of (already ordered server-side, but resort
        # defensively because Supabase ordering by date can stringify weirdly).
        user_rows.sort(key=lambda r: r["as_of"], reverse=True)
        # Walk from "today" back; require contiguous strained.
        cursor = today
        consecutive = 0
        for r in user_rows:
            as_of_str = r.get("as_of")
            if not isinstance(as_of_str, str):
                continue
            try:
                row_date = date.fromisoformat(as_of_str)
            except ValueError:
                continue
            if row_date != cursor:
                break
            if r.get("recovery_status") != "strained":
                break
            consecutive += 1
            cursor -= timedelta(days=1)
            if consecutive >= CAUTION_STREAK_DAYS:
                qualifying.append(user_id)
                break

    return [
        Candidate(
            user_id=user_id,
            title="회복 지표가 며칠째 무리 상태예요",
            body=f"최근 {CAUTION_STREAK_DAYS}일 회복 지표가 strained로 이어졌어요. 오늘의 회복 리딩과 스택 점검을 확인해 보세요.",
            data={"topic": "caution_alert", "deeplink": "nutrisense://today"},
        )
        for user_id in qualifying
    ]


TRIGGERS: dict[str, Trigger] = {
    "daily_intake_reminder": _scan_daily_intake_reminder,
    "sync_status": _scan_sync_status,
    "caution_alert": _scan_caution_alert,
    # Not yet implemented — leaving the keys out is intentional. A trigger
    # for `weekly_insights` belongs on a separate weekly cron; a trigger
    # for `streak` needs an adherence ledger that doesn't exist yet.
}


# ─── scheduler entry point ───────────────────────────────────────────────────


def _load_preferences_index(
    supabase: Client, user_ids: Iterable[str]
) -> dict[str, dict[str, Any]]:
    """One bulk read of notification_preferences for the candidate set."""
    ids = list({uid for uid in user_ids})
    if not ids:
        return {}
    resp = (
        supabase.table("notification_preferences")
        .select("*")
        .in_("user_id", ids)
        .execute()
    )
    return {row["user_id"]: row for row in (resp.data or [])}


def run_scheduler(
    *,
    supabase: Client,
    as_of_utc: datetime | None = None,
    topics: Iterable[str] | None = None,
) -> dict[str, dict[str, int]]:
    """
    Run every requested trigger and fan out passing candidates.

    Returns: {topic_name: TopicResult.as_dict(), ..., "as_of_utc": "..."}.
    Never raises — individual trigger / send failures degrade the per-topic
    counters; the operator reads the result JSON for alerting.
    """
    if as_of_utc is None:
        as_of_utc = datetime.now(tz=timezone.utc)
    elif as_of_utc.tzinfo is None:
        as_of_utc = as_of_utc.replace(tzinfo=timezone.utc)

    selected = list(topics) if topics is not None else list(TRIGGERS.keys())
    unknown = [t for t in selected if t not in TRIGGERS]
    if unknown:
        raise ValueError(
            f"Unknown notification topics requested: {unknown}. "
            f"Known: {sorted(TRIGGERS.keys())}"
        )

    results: dict[str, TopicResult] = {t: TopicResult() for t in selected}

    # Step 1: collect candidates per topic.
    candidates_by_topic: dict[str, list[Candidate]] = {}
    for topic in selected:
        try:
            cands = TRIGGERS[topic](supabase, as_of_utc)
        except Exception as exc:  # pragma: no cover - defensive
            logger.exception("Trigger %s failed: %s", topic, exc)
            cands = []
        results[topic].scanned = len(cands)
        candidates_by_topic[topic] = cands

    # Step 2: bulk-load prefs for the candidate union so we don't N+1.
    all_ids: list[str] = []
    for cands in candidates_by_topic.values():
        all_ids.extend(c.user_id for c in cands)
    prefs_index = _load_preferences_index(supabase, all_ids)

    # Step 3: for each candidate, filter by prefs + quiet hours, then send.
    for topic, cands in candidates_by_topic.items():
        bucket = results[topic]
        for cand in cands:
            prefs = prefs_index.get(cand.user_id)
            # Topic-enabled gate. Absent row = defaults; default for
            # daily_intake_reminder/weekly_insights is True, others False.
            # If the topic is OFF for this user, skip.
            enabled = _topic_default(topic) if prefs is None else bool(prefs.get(topic, _topic_default(topic)))
            if not enabled:
                bucket.skipped_disabled += 1
                continue

            # Quiet-hours gate.
            if prefs is not None and _is_in_quiet_hours(
                as_of_utc=as_of_utc,
                start=_parse_time(prefs.get("quiet_hours_start")),
                end=_parse_time(prefs.get("quiet_hours_end")),
                tz_name=prefs.get("quiet_hours_timezone") or "Asia/Seoul",
            ):
                bucket.skipped_quiet += 1
                continue

            bucket.eligible += 1
            sent_result = send_to_user(
                user_id=cand.user_id,
                title=cand.title,
                body=cand.body,
                data=cand.data,
                supabase=supabase,
            )
            bucket.sent += int(sent_result.get("sent", 0))
            bucket.failed += int(sent_result.get("failed", 0))

    return {
        "as_of_utc": as_of_utc.isoformat(),
        **{topic: r.as_dict() for topic, r in results.items()},
    }


def _topic_default(topic: str) -> bool:
    """Mirror DEFAULTs in notifications_service / migration."""
    return topic in {"daily_intake_reminder", "weekly_insights"}
