# Push notification scheduler

> Created 2026-05-13 as a follow-up to B019 (push notification scaffolding). Closes the "scheduler that calls `send_to_user()` on cron" item left open when B019 landed.

## What this exists for

B019 shipped the push-notification persistence + Expo fan-out seam (`app.services.notifications_service.send_to_user`), but nothing called that seam. This document covers the module that decides **which user gets which notification, when**.

Today's triggers (cron-ready):

| Topic | Pref column | Trigger rule | Default opt-in |
|---|---|---|---|
| `daily_intake_reminder` | `daily_intake_reminder` | Fire once per run for every user with the topic enabled. Operator chooses run cadence (morning local TZ). | true |
| `sync_status` | `sync_status` | User's `wearable_connections.last_synced_at` is older than 24h. `NULL` last sync only counts as stale once the connection itself is >24h old (avoids nagging a brand-new connection). | false |
| `caution_alert` | `caution_alert` | User's last 3 `recovery_summaries` (today + day-1 + day-2) are all `recovery_status='strained'`. Today's row must exist (no stale read) and any non-strained day or calendar gap aborts the streak. | false |

Topics defined on the schema but NOT yet wired here:

- `weekly_insights` — needs a separate weekly cron and the report generator hasn't shipped yet.
- `streak` — needs an adherence ledger (`supplement_logs.active` is intent, not actual intake — see B020).

Adding either is a one-function change: write a new `_scan_<topic>(supabase, as_of_utc) -> list[Candidate]` and register it in `TRIGGERS`. The pref + quiet-hours filtering is shared.

## Scheduler contract

`app.services.notification_scheduler.run_scheduler(*, supabase, as_of_utc=None, topics=None)` returns a JSON-serialisable summary:

```json
{
  "as_of_utc": "2026-05-13T08:00:00+00:00",
  "daily_intake_reminder": {
    "scanned": 248,
    "eligible": 211,
    "sent": 209,
    "failed": 2,
    "skipped_disabled": 14,
    "skipped_quiet": 23
  },
  "sync_status": { "scanned": 17, "eligible": 17, "sent": 17, "failed": 0, "skipped_disabled": 0, "skipped_quiet": 0 },
  "caution_alert": { "scanned": 4, "eligible": 4, "sent": 4, "failed": 0, "skipped_disabled": 0, "skipped_quiet": 0 }
}
```

Counter semantics:

- `scanned` — candidates the trigger produced (before any pref filter).
- `eligible` — passed both the topic-enabled gate and the quiet-hours gate.
- `sent` / `failed` — counts from Expo's per-token ticket response.
- `skipped_disabled` — candidate user has the topic toggled OFF.
- `skipped_quiet` — candidate user is inside their configured quiet-hours window right now.

The function never raises on per-user failures; the summary is the only audit surface today. A persistent `notification_sends` audit table is the right next step but is out of scope for this iteration.

## Quiet hours

`notification_preferences.quiet_hours_{start,end}` are `TIME` values in the user's `quiet_hours_timezone`. The scheduler:

1. Resolves "now" into the user's TZ.
2. Treats `[start, end)` as the window. When `start > end` the window wraps midnight (e.g. 22:00 → 07:00). When `start == end` the window is empty.
3. Unknown TZ name → falls back to UTC and logs a warning. The bundled `tzdata` requirement (added 2026-05-13) means this path should only trigger on a malformed value in the DB.

## Running it

### CLI (recommended for first-open)

```bash
# All known topics, real send.
cd backend-api
.venv/Scripts/python scripts/run_notification_scheduler.py

# A single topic.
.venv/Scripts/python scripts/run_notification_scheduler.py --topics daily_intake_reminder

# Smoke-test before going live — scan only, no Expo call.
.venv/Scripts/python scripts/run_notification_scheduler.py --dry-run

# Replay against a specific 'now' (UTC ISO).
.venv/Scripts/python scripts/run_notification_scheduler.py --as-of "2026-05-13T08:00:00+00:00"
```

The script reads Supabase credentials from `backend-api/.env`. Exit code is 0 even when individual user sends fail — the JSON carries the counts. Exit code is non-zero only on hard config errors (bad `--topics`, missing env).

### Cron pattern (operator picks)

The scheduler is portable; pick one of:

1. **GitHub Actions** (recommended for free / external):
   ```yaml
   # .github/workflows/notifications.yml
   on:
     schedule:
       - cron: '0 23 * * *'  # 08:00 KST = 23:00 UTC previous day
   jobs:
     run:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-python@v5
           with: { python-version: '3.11' }
         - run: pip install -r backend-api/requirements.txt
         - run: python backend-api/scripts/run_notification_scheduler.py
           env:
             SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
             SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
   ```

2. **Fly.io machine cron** — drop the CLI invocation into a separate worker machine triggered by `fly machine run --schedule daily`.

3. **pg_cron + `http` extension** — pg_cron alone can't hit our Python code, but a future internal route (`POST /v1/internal/notifications/run` guarded by a shared secret) could let Supabase pg_cron + `http` poke the API. Not implemented yet.

Recommended cadence: one daily 08:00 KST run covering all three topics. The triggers self-throttle:
- `daily_intake_reminder` fires once per run by design.
- `sync_status` only fires for users whose sync is already >24h stale.
- `caution_alert` only fires when the 3-day streak rule trips.

## Operational gotchas

- **Double-run produces double-pushes.** Today there's no idempotency ledger. If the cron fires twice within the same hour, eligible users get the same push twice. Annoying, not unsafe; add `notification_sends` audit table when the user count makes this matter.
- **`failed` count is the Expo ticket count, not delivery confirmation.** Expo accepts the ticket; APNs / FCM may still drop the message. Receipt polling is a future enhancement.
- **Stale Expo tokens stay in the DB.** When Expo returns `DeviceNotRegistered`, the scheduler logs it in `failed` but does NOT delete the token. Retention policy purges devices unseen for >90 days (B018), which is the current cleanup path.
- **Korean copy is hardcoded in the trigger functions.** When `safety-copy-review` reviews the strings, edit them in `app/services/notification_scheduler.py` — they live next to the trigger so review is a single-file pass.

## What this does NOT cover

- **`weekly_insights` + `streak`** — schema column exists; trigger not implemented.
- **Per-send audit ledger** — counters live in run output only.
- **Personalised copy** — every user in a given topic gets identical title/body.
- **APNs / FCM key registration for production push delivery** — separate work; today the dev build uses Expo's relay.
- **Cron scheduling itself** — operator decision (GitHub Actions vs Fly machine vs pg_cron+http).
