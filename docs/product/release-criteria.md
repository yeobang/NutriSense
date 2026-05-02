# Release criteria

<!-- Update when: a new critical user journey is added, the deployment stack changes, or legal/safety requirements shift. -->

Minimum bar before tagging a release, submitting store builds, or flipping production feature flags for NUTRISENSE.

## Release governance

- **Release approver**: product owner or designated engineer must sign off before store submission.
- **QA hold period**: minimum 48 hours between RC build and store submission for critical flows.
- **Crash rate threshold**: < 1% crash-free session rate degradation vs. the prior release is a go/no-go blocker. Check via Expo EAS Insights or equivalent analytics before submitting.
- **Staged rollout**: initial launch at 10% → 50% → 100% over 48 hours, monitoring for crash or error rate spikes at each stage.

## Must pass

1. **Critical user journeys** on staging or a release candidate build:
   - Authentication (sign-up, sign-in, session recovery)
   - Profile setup (age, sex, pregnancy status, conditions, medications, allergies)
   - Scan label via camera — OCR review — confirm — save to stack (at least one real label per supported language: Korean, English, Japanese, Chinese)
   - Manual entry fallback (user bypasses OCR)
   - Result summary (extracted ingredients, stack overlap, caution flags)
   - AI assistant panel (explanation, disclaimer visible, fallback if AI unavailable)
   - Stack view (current supplements)
   - Settings and account (profile edit, delete account if supported)

2. **Schema and API lockstep**: any migration or RLS change is deployed with compatible app and `backend-api` versions. Rollback or forward-fix plan documented for risky DDL. Log in `docs/product/portfolio-log.md`.

3. **No known Sev-1 regressions**. Sev-1 = data loss, auth bypass, crash on launch, incorrect health classification shown without disclaimer, or prohibited medical claim surfaced to the user.

4. **Safety-sensitive copy reviewed**: any changed user-visible string about health outcomes, supplement effects, dosing, or AI explanations must pass `.claude/skills/safety-copy-review/SKILL.md`.

5. **OCR gate**: for any OCR pipeline change, at least one real-world label test confirmed per supported language on the RC build. Confidence thresholds must behave as configured.

6. **AI assistant gate**: for any AI route or prompt template change, the AI response must:
   - Include the disclaimer in the response
   - Not contain prohibited language (diagnosis, treatment, guarantees)
   - Fall back gracefully when the AI provider is unavailable

7. **Multilingual label support**: at least one real-world label in Korean, English, Japanese, and Chinese must parse correctly on the RC build before each release that touches the OCR pipeline.

## Should pass

- Smoke on **slow network or offline** paths for core journeys.
- **Crash / analytics dashboards** checked for new spikes in the RC window.
- **Store metadata** updated: screenshots, descriptions, privacy policy link, age rating — when UI or data collection changed.
- **Feature flags** set to correct defaults for production; kill switch confirmed if rollout is gradual.

## Pre-store submission checklist (mobile)

- [ ] Bundle ID, versionCode / CFBundleVersion, and build number are correct.
- [ ] Environment endpoints point to production (not staging). See `docs/product/engineering-harness.md`.
- [ ] App Store / Play Store privacy labels match actual data collection (health data, camera, storage).
- [ ] Expo / EAS build profile is `production`.
- [ ] AI disclaimer visible on all AI assistant responses — no user path skips it.
- [ ] All four OCR languages tested on RC build.

## Documented exceptions

If shipping with known issues, list them in release notes with: **severity**, **affected users**, **workaround**, and **follow-up owner + date**.

## References

- Pre-launch plan: `docs/product/pre-launch-strategy-plan.md`
- Codex skill: `.codex/skills/release-readiness-check/SKILL.md`
- Agent: `.claude/agents/qa-release.md`
- Portfolio log: `docs/product/portfolio-log.md`
- Engineering setup: `docs/product/engineering-harness.md`
