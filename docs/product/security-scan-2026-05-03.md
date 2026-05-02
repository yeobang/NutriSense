# Security scan — 2026-05-03

Purpose: T5.5 dependency vulnerability scan snapshot before production infrastructure work.

## Commands

```bash
cd backend-api
python -m pip_audit -r requirements.txt

cd ../nutriSenseApp
npm audit --audit-level=high
```

## Backend result

Initial scan found 8 vulnerabilities:

| Package | Installed | Finding | Fix |
|---|---:|---|---|
| `python-dotenv` | 1.0.1 | CVE-2026-28684 | 1.2.2 |
| `python-jose` | 3.3.0 | PYSEC-2024-232 / PYSEC-2024-233 | 3.5.0 |
| `pytest` | 8.3.4 | CVE-2025-71176 | 9.0.3 |
| `starlette` | 0.41.3 | CVE-2025-54121 / CVE-2025-62727 | via FastAPI upgrade |

Mitigation committed:

- `fastapi==0.136.1`
- `python-dotenv==1.2.2`
- `python-jose[cryptography]==3.5.0`
- `pytest==9.0.3`
- `pytest-asyncio==1.3.0` for pytest 9 compatibility

Verification after mitigation: `python -m pip_audit -r requirements.txt` reports no known backend vulnerabilities.

## Mobile result

`npm audit --audit-level=high` completed with exit code 0. It reported 15 moderate vulnerabilities under Expo transitive dependencies (`postcss`, `uuid`, `@expo/*` tree). The suggested `npm audit fix --force` would install `expo@49.0.23`, which is a breaking downgrade from the current Expo 54 stack, so it was not applied.

Follow-up: revisit after Expo SDK dependency updates are available for the current SDK line, or handle through an Expo-supported SDK upgrade path.
