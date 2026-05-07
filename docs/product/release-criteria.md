# Release criteria

<!-- Update when: a new critical user journey is added, the deployment stack changes, or legal/safety requirements shift. -->

Minimum bar before tagging a release, submitting store builds, or flipping production feature flags for NUTRISENSE.

## Release governance

- **Release approver**: product owner or designated engineer must sign off before store submission.
- **QA hold period**: minimum 48 hours between RC build and store submission for critical flows.
- **Crash rate threshold**: < 1% crash-free session rate degradation vs. the prior release is a go/no-go blocker. Check via Expo EAS Insights or equivalent analytics before submitting.
- **Staged rollout**: initial launch at 10% → 50% → 100% over 48 hours, monitoring for crash or error rate spikes at each stage.

## Must pass

> Post 2026-05-04 pivot: critical journeys now anchor on the recovery + supplement-stack experience. OCR/multilingual gates remain as sub-feature gates.

1. **Critical user journeys** on staging or a release candidate build:
   - Authentication (sign-up, sign-in, session recovery)
   - Profile setup (DOB, gender, exercise type + frequency, pregnancy status, conditions, medications, allergies, preferred reference source)
   - **HealthKit permission flow** — granted / partial / denied paths each have a working screen and produce expected behavior in the home tab
   - **Today's recovery read** — wearable summary + stack-related caution badges + AI explanation, on a real test device with ≥7 days of HealthKit history
   - **Recovery insufficient-data path** — first-day user lands on a clean empty state, not an error
   - Recent state capture (fatigue / poor sleep / stress / soreness / low appetite)
   - Stack management (manual add, edit, delete, active/inactive toggle)
   - Stack input via OCR sub-feature: scan front → ingredient panel → review → save
   - **AI Condition Assistant panel** (explanation grounded in reviewed Evidence cards, disclaimer visible, fallback if AI unavailable)
   - **Evidence card detail surface** — `evidence_level` and review status visible, source references behind affordance
   - Settings and account (profile edit, manage HealthKit scopes, delete account if supported)

2. **Schema and API lockstep**: any migration or RLS change is deployed with compatible app and `backend-api` versions. Rollback or forward-fix plan documented for risky DDL. Log in `docs/product/portfolio-log.md`.

3. **No known Sev-1 regressions**. Sev-1 = data loss, auth bypass, crash on launch, incorrect health classification shown without disclaimer, prohibited medical claim surfaced to the user, or unreviewed Evidence card cited in AI output.

4. **Safety-sensitive copy reviewed**: any changed user-visible string about health outcomes, supplement effects, dosing, recovery readings, or AI explanations must pass `.claude/skills/safety-copy-review/SKILL.md`.

5. **Recovery analyzer gate**: any change to the deterministic recovery analyzer (rules version, caution-signal vocabulary, baseline windowing) requires:
   - Determinism test: same input + same `rules_version` produces identical output
   - Insufficient-data behavior preserved: `recovery_status = insufficient_data` when <7 days history for a key signal
   - Per-user baseline (not population norms) verified

6. **AI Condition Assistant gate**: any AI route, model, or prompt template change requires:
   - Disclaimer present on every response
   - No prohibited language (diagnosis, treatment, prescriptive supplement claims, "this means you have X")
   - Only `review_status = reviewed` Evidence cards retrieved into output
   - Graceful fallback when the AI provider is unavailable (deterministic analysis surfaces alone are acceptable)

7. **Evidence Library gate**: every Evidence card cited in AI output must be `review_status = reviewed`, must have a non-null `reviewed_by`, and must show `evidence_level` in the UI.

8. **OCR sub-feature gate**: when the OCR pipeline changes, at least one real-world label test confirmed per supported language (KR / EN / JP / ZH) on the RC build. Confidence thresholds behave as configured. (Sub-feature; not a release blocker on releases that don't touch the OCR pipeline.)

## Should pass

- Smoke on **slow network or offline** paths for core journeys (recovery cached, stack cached, AI fallback).
- **HealthKit revoke path** — toggling HealthKit off in iOS Settings does not crash the app; future syncs stop cleanly.
- **Crash / analytics dashboards** checked for new spikes in the RC window.
- **Store metadata** updated: screenshots, descriptions, privacy policy link, age rating — when UI or data collection changed. Health data usage description must reflect HealthKit scopes.
- **Feature flags** set to correct defaults for production; kill switch confirmed if rollout is gradual.

## Pre-store submission checklist (mobile)

- [ ] Bundle ID, versionCode / CFBundleVersion, and build number are correct.
- [ ] Environment endpoints point to production (not staging or cloudflared dev tunnel). See `docs/product/engineering-harness.md`.
- [ ] App Store / Play Store privacy labels match actual data collection (health data via HealthKit, camera, storage, AI request audit).
- [ ] HealthKit usage descriptions in `Info.plist` are present and accurate for every requested scope.
- [ ] Expo / EAS build profile is `production` (note: HealthKit requires a development build / EAS Build, not Expo Go — verified before RC).
- [ ] AI disclaimer visible on all AI Condition Assistant responses — no user path skips it.
- [ ] Evidence cards in production seed are all `review_status = reviewed`.
- [ ] Recovery analyzer `rules_version` matches deployed backend.
- [ ] OCR sub-feature: KR + EN languages tested on RC build at minimum (JP / ZH if release touches them).

## Documented exceptions

If shipping with known issues, list them in release notes with: **severity**, **affected users**, **workaround**, and **follow-up owner + date**.

## References

- Pre-launch plan: `docs/product/pre-launch-strategy-plan.md`
- Codex skill: `.codex/skills/release-readiness-check/SKILL.md`
- Agent: `.claude/agents/qa-release.md`
- Portfolio log: `docs/product/portfolio-log.md`
- Engineering setup: `docs/product/engineering-harness.md`
