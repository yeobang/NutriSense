# Backend Test Groups

Pytest groups are assigned automatically in `tests/conftest.py`:

- `unit`: service/model tests with mocked external dependencies
- `route`: FastAPI route tests (`test_routes_*.py`)
- `integration`: live Supabase persistence-boundary tests under `tests/integration/`

## Running

From `backend-api/`:

```bash
.venv/bin/python -m pytest -m unit -q
.venv/bin/python -m pytest -m route -q
.venv/bin/python -m pytest -m "unit or route" -q
```

## Live Supabase Integration

The live persistence suite is:

```text
tests/integration/test_supabase_persistence.py
```

It requires:

- `SUPABASE_TEST_URL`
- `SUPABASE_TEST_SERVICE_ROLE_KEY`

Recommended local flow:

1. Start Docker.
2. Run `supabase start` from the repo root.
3. Apply migrations and seed data with `supabase db reset`.
4. Export the local API URL and service-role key into the two env vars above.
5. Run `.venv/bin/python -m pytest -m integration -q`.

What the integration suite uses real persistence for:

- `create_supplement_log()` against `public.create_supplement_log_tx`
- `normalize_ocr_session()` writes to `ocr_sessions`
- `create_analysis_run()` writes to `analysis_runs` and `analysis_results`
- auth admin user creation plus `profiles` bootstrap for FK-safe test users
- DB trigger enforcement for `analysis_runs.input_snapshot` and `analysis_runs.rules_version`

What remains mocked inside the integration suite:

- Google Vision network call in OCR normalization

This is intentional: the goal is DB-boundary confidence, not external OCR-provider coverage.
