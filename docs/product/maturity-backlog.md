# Maturity backlog — 3년 운영 가정 회원/건강 데이터 갭

> Created 2026-05-11 from a full audit of the member-management / health-data / wearable-persistence / supplement-tracking surface. The blocker entries `B015` ~ `B023` in `.claude/state/blockers.json` are the high-signal "do this" list; this file is the **detailed dimensional view** that each blocker points back to.

Each dimension below has two sections:

- **현재**: what exists today, with file paths.
- **갭**: what's missing for a 3-year-old mature product, with linked blocker id where appropriate.

## Status updates

- 2026-05-13: `B020` closed. Added health history visibility, editable recent-state history, `supplement_adherence_logs`, supplement schedule/product metadata, and OCR label image retention.
- 2026-05-13: `B021` partially reduced. Backend recovery reads now dedupe same-day wearable source rows by signal completeness, then source priority. Health history surfaces stale sync, connection error, and recent no-wear days. Remaining B021 scope: in-app Apple Health `export.xml` import flow.

---

## 1. User Profile Data Model

**현재**

- `profiles` table — `id`, `full_name`, `date_of_birth`, `gender` (male/female/other/prefer_not_to_say), `conditions[]`, `medications[]`, `allergies[]`, `life_stage` (child/teen/adult/pregnant/postpartum/senior), `goals[]`, `timezone`, `preferred_language`, `pregnancy_status`, `reference_source` (kdca/nih/cns/mhlw).
- Profile-setup screen — `nutriSenseApp/app/profile-setup.tsx` captures dob/gender/goals/activity level/pregnancy/reference source plus conditions/medications/allergies free-text. **`weight` and `height` are in the component state but never sent to the backend.**
- Backend — `backend-api/app/api/routes/profile.py` (GET / PUT).

**갭** — `B017`

- `height_cm` / `weight_kg` / `bmi_at_signup` not persisted (UI captures, DB drops).
- No `training_type` (running / cycling / lifting / other), `training_frequency_per_week`, `training_intensity_preference`.
- `life_stage` is a single point-in-time value — no history of "pregnant March → June 2025".
- No profile completeness tracking ("you've filled 6/10 health fields") for targeted nudges.

---

## 2. Account Lifecycle

**현재**

- Supabase Auth via `nutriSenseApp/app/login.tsx` (`signUp` / `signInWithPassword`).
- `/profile-setup` route gates new users before tabs.
- Sign-out button in settings.

**갭** — `B015`

- Email verification / double opt-in not surfaced in app (Supabase may handle server-side; not visible).
- No password reset / change UI.
- **Account deletion**: `settings.tsx` shows the label, `onPress={() => {}}` — not implemented. No backend route.
- **Data export**: same — UI label, no implementation.
- Multi-device session list / "sign out from other devices" not exposed.
- No account-recovery fallback when locked out.
- No inactive-account handling.

---

## 3. Health History Retention

**현재**

- `wearable_daily_metrics` (migration `20260504000100`), `recovery_summaries`, `recent_state_logs` (`20260427000300`), `supplement_logs`, `nutrient_entries`, `ai_explanations`, `ai_assistant_sessions` — all persist per-user.
- RLS enforces per-user isolation; cascade-delete from `auth.users`.

**갭** — `B018`, `B020`

- No retention/archival policy. OCR sessions migration mentions "90-day retention placeholder" comment, but **no actual TTL job runs**.
- No queryability story for 3-year-old data — unclear if archived, cold-stored, or just sitting in the live table.
- No UI for the user to view their own history (recovery trend, recent_state history, supplement history). Data accumulates invisibly.
- No edit-past-entry flow ("I want to backfill last night's sleep").
- No "you didn't sync for 5 days" surfacing.

---

## 4. Supplement-Stack Tracking Depth

**현재**

- `supplement_logs.active` BOOLEAN + `deactivated_at` TIMESTAMPTZ (soft-delete model, migration `20260413000400`).
- `frequency` field (daily / twice_daily / weekly / as_needed).
- `price_per_serving` + `currency_code`.
- `source` (ocr / manual), `catalog_id` FK.

**갭** — `B020`

- Schedule precision: no `time_of_day`, `with_food`, `every_other_day`, dose-timing patterns.
- **Adherence**: `active` is intent ("I'm on this stack"), NOT a daily-intake record. No "did I take it today?" check-in table.
- Brand / SKU / batch_number not tracked beyond `name`.
- OCR `label_image_path` lives on `ocr_sessions` only — not preserved on `supplement_logs`.
- No refill reminders (`quantity_remaining`, `next_refill_date`).
- No explicit switch history (Brand A → Brand B audit trail).

---

## 5. Wearable Data

**현재**

- `wearable_daily_metrics.source` CHECK allows `apple_health` / `apple_health_export_xml` / `garmin` (after migration `20260510000300`).
- `wearable_connections` table — `scope_status` JSONB, `last_synced_at`, `last_attempted_at`, `last_error`.
- Signals: sleep total + stages (deep/REM/core), resting HR, HR percentiles (P10/P50/P90), HRV (SDNN), respiration, workouts summary, training_load_7d.

**갭** — `B021`

- No multi-source merge / dedup when Apple Watch + Garmin write the same day.
- No "wearable connection lost" / "last sync failed >24h" notifications (depends on `B019`).
- No in-app `export.xml` import flow — only CLI (`scripts/seed-wearable-from-export.py`).
- No "no-wear day" surfacing — gaps in data are silent.
- No data-freshness alert when sync fails for >24h.

---

## 6. Notifications + Engagement

**현재**

- `settings.tsx` has 3 toggles (`dailyReminders`, `weeklyInsights`, `deficiencyAlerts`) — **wired only to local React state**, not persisted.

**갭** — `B019`

- No `notification_preferences` table.
- No FCM (Android) / APNs (iOS) integration.
- No scheduled reminder job (daily supplement intake, daily recovery prompt).
- No caution alerts ("HRV below baseline 3 days in a row").
- No sync-status push.
- No streak / habit notifications.
- No quiet hours / per-topic opt-in/out.

---

## 7. Privacy & Consent

**현재**

- DB level: `ON DELETE CASCADE` from `auth.users` → `profiles` (migration `20260411000001`).
- RLS policies enforce per-user read access on all user-owned tables.

**갭** — `B015`, `B016`

- No `user_consents` table (which version, when accepted, for which scopes).
- No data-export route or UI.
- No deletion route or UI (DB cascade rule exists but no caller).
- No PIPA (개인정보 보호법) / 식약처 (MFDS) compliance layer — no data-processing-agreement record, no retention policy entry, no 3rd-party audit log.
- No sharing audit ("permitted export to clinician on date X").
- No `profile_audit_log` for conditions/medications/allergies mutations (only `updated_at` on the row).

---

## 8. Subscription / Monetization Scaffold

**현재**

- Nothing. Settings UI shows a `premiumMember` badge but it's hardcoded mock copy.

**갭** — `B023`

- No `profiles.subscription_tier` / `subscription_expires_at`.
- No paywall feature gates (premium evidence cards, pharmacist consultation, history depth).
- No App Store / Stripe receipt validation table.
- No trial tracking (`trial_started_at`, `trial_days_remaining`).
- No churn-risk flag.

---

## 9. Goals / Progress Tracking

**현재**

- `profiles.goals TEXT[]` (migration `20260413000300`) stores selected goals (energy, immunity, sleep, fitness, stress, cognitive, weight, heart).

**갭** — `B022`

- Goals don't drive analyzer prioritisation, evidence retrieval ranking, or AI assistant focus — purely cosmetic.
- No start/end date on a goal (can't model "4-week sleep improvement").
- No progress measurement vs. own baseline.
- No streak / habit counter.
- No periodic goal-review nudge.

---

## 10. Professional / Family Connection

**현재**

- Internal review infra: `reviewers`, `expert_review_queue`, `expert_review_audit` (migration `20260504000200`) — for Evidence Library curation, not user-facing.
- `consultation_reports` table (migration `20260413000600`) — formatted handoff report exists in DB but no route to generate or download.

**갭** — `B023`

- No pharmacist link / referral table or "share my report" feature.
- No PDF export or `/v1/account/export-for-clinician` route.
- No family / multi-member household support — 1 account = 1 person.
- No partner / coach view-only invite.

---

## 11. Audit & Ops

**현재**

- OCR (`ocr_sessions`), AI (`ai_explanations`, `ai_assistant_sessions`), Evidence (`expert_review_audit`) are append-only audit tables — immutable after write.
- RLS enforced at DB level.

**갭** — `B016`, `B023`

- No profile change audit (only `updated_at`).
- No admin / support backend routes (lookup, restore, suspend).
- No abuse / account-status flag (`active` / `suspended` / `banned`).
- No ops-metrics tables (new users / churn / wearable sync success rate).

---

## Top 5 priorities (ranked by user value + risk)

| Rank | Blocker | Why first |
|---|---|---|
| 1 | `B015` — Account deletion + data export | Legal blocker. GDPR / PIPA right-to-erasure + portable export are app-store / Korea release gating. |
| 2 | `B016` — User consent record + profile audit log | Same regulatory cluster as 1; both want one schema pass. |
| 3 | `B017` — height/weight + biometric baseline | Quick win — UI already captures them; just add columns + persist. Restores feature accuracy. |
| 4 | `B018` — Wearable + recovery retention/archival | Scaling + data-liability time bomb; needs design now even if implementation lands later. |
| 5 | `B019` — Push notification backend | Retention feature surface that's currently fake (toggles don't persist). Unlocks `B021` sync alerts + supplement adherence. |

`B020` through `B023` are non-blocking but should ship before year 1 of operations.

---

## Cross-references

- High-signal task list: `.claude/state/blockers.json` (entries `B015` ~ `B023`).
- Direction-sharpening that defers pharmacist matching + curated marketplace: `docs/product/portfolio-log.md` 2026-05-11 "Product direction sharpening" entry.
- Existing per-feature specs: `docs/product/wearable-recovery-spec.md`, `evidence-library.md`, `pharmacist-review.md`, `domain-model.md`.
