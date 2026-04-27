---
name: release-readiness-check
description: Verify a NUTRISENSE release is shippable—smoke paths, migrations, env config, store assets, and known issues—before tagging or submitting builds.
---

# Release readiness check

Use this skill before cutting a release, submitting to app stores, or enabling a production feature flag for NUTRISENSE.

## Preconditions

- Release scope is known: version bump, tickets or PRs included.
- Staging environment is running with the RC build.
- Target environment (staging vs production) and required secrets are configured.

## Checklist

### Product & QA

- **Critical journeys** (must pass on RC build):
  - [ ] Authentication: sign-up, sign-in, session recovery
  - [ ] Onboarding: profile setup, first supplement prompt
  - [ ] Add supplement via OCR: capture → normalize → review → save
  - [ ] Add supplement manually (fallback)
  - [ ] Analysis view: reduce / keep / consider adding summary
  - [ ] Settings / account: profile edit, delete account if supported
- **Regression**: areas touched by this release; extra attention to auth, OCR pipeline, and data migration flows.
- **Edge cases**: offline / slow network, camera permission denied, empty states, low OCR confidence path.

### Backend & data

- [ ] **Migrations**: applied in order on staging; rollback or forward-fix plan documented for risky DDL.
- [ ] **RLS / API lockstep**: breaking changes deployed with compatible `nutriSenseApp/` and `/backend-api` versions.
- [ ] **Feature flags**: default states correct for production; kill switch exists for gradual rollouts.

### Mobile / client

- [ ] Correct bundle ID, versionCode / CFBundleVersion, and build number.
- [ ] Environment endpoints point to production (not staging).
- [ ] Expo / EAS build profile is `production`.
- [ ] App Store / Play Store privacy labels match actual data collection.

### Safety & copy

- [ ] New user-visible health or outcome strings reviewed with `safety-copy-review` skill.
- [ ] Disclaimers still present on analysis result screens.
- [ ] "참고용" / non-diagnostic framing confirmed on OCR results and analysis summaries.

### OCR pipeline (if changed in this release)

- [ ] At least one real-world supplement label tested on the RC build.
- [ ] Confidence threshold behavior confirmed: low-confidence blocks auto-save, Edit/Retake UI is present.

## Output

Produce a short **go / no-go** summary:
- What was verified
- Open risks (with owner and mitigation)
- "Known issues" for release notes if shipping with exceptions

## Done when

Release is approved with documented exceptions, or blockers are listed with owners before ship. Log the release decision in `docs/product/portfolio-log.md` if cross-package.
