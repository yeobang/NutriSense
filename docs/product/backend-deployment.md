# Backend deployment options (B004)

This document holds the **options** for the production backend host and
the **prep work that's already done** so a final decision can ship in one
deploy. The decision itself — which host to use — is intentionally left
open: it depends on cost, region, and other infra choices that are
out-of-scope for the engineering pass.

## What's already in the repo

- [`backend-api/Dockerfile`](../../backend-api/Dockerfile) — multi-stage,
  Python 3.11-slim, runs `uvicorn` on `${PORT:-8000}` with 2 workers.
  Uses a non-root user. Honors `$PORT` so the same image runs on Fly.io,
  Render, Cloud Run, Railway, etc.
- [`backend-api/.dockerignore`](../../backend-api/.dockerignore) — keeps
  `venv/`, `.env*`, the GCP service-account JSON, tests, caches out of
  the image.
- [`backend-api/fly.toml`](../../backend-api/fly.toml) — Fly.io Machine
  config in `nrt` (Tokyo) with auto-stop scaling, healthcheck, and a
  shared-cpu-1x / 512 MB VM.
- [`backend-api/render.yaml`](../../backend-api/render.yaml) — Render
  Blueprint, `singapore` region, `starter` plan, healthcheck, env-var
  contract listed.

## Comparison matrix

| | **Fly.io** | **Render** | **Cloud Run (GCP)** |
|---|---|---|---|
| Region nearest KR | `nrt` (Tokyo) — `icn` (Seoul) is on the roadmap | `singapore` — no Seoul yet | `asia-northeast3` (Seoul) — best |
| Cold start | ~1-3 s when auto-stopped | ~30-60 s on free; ~5 s on starter | ~2-5 s; faster on min-instance ≥ 1 |
| Scale to zero | Yes (`auto_stop_machines = "stop"`) | Free plan only; paid plans always-on | Yes (default), set `--min-instances 1` to disable |
| Always-on cost (512 MB) | ~$2/mo (shared-cpu-1x) + $1.94 IPv4 | $7/mo starter | Pay-per-request; ~$0 if idle, ~$5-15 typical low-traffic |
| HealthKit-friendly latency | Tokyo good, Seoul better | Singapore noticeably worse | Seoul best |
| Native config in repo | `fly.toml` | `render.yaml` Blueprint | `cloudbuild.yaml` (not added — let me know if needed) |
| Secret contract | `fly secrets set ...` | dashboard env vars | Secret Manager + IAM |
| GCP service-account JSON handling | Set as one big secret, write to `/tmp` on boot | Same | Native — mount Secret Manager directly |
| Logs | `fly logs` | dashboard + log drains | Cloud Logging |
| Custom domain + TLS | included | included on starter+ | Cloud Run domain mapping |

### Recommendation pointers

- **For lowest cost while pre-launch**: Fly.io `auto_stop_machines = "stop"` so the machine sleeps when nobody hits it, ~$2-4/mo total.
- **For lowest p50 latency from KR**: Cloud Run in `asia-northeast3` (Seoul). Bigger learning curve and per-request billing, but it's the only option that puts the API physically in-country.
- **For zero-thinking ops**: Render `starter` ($7/mo). Healthchecks, custom domain, logs, autodeploy from `main` are all 1 click.

## How to deploy (per host)

### Fly.io

```bash
cd backend-api
fly launch --no-deploy --copy-config --name nutrisense-backend --region nrt
fly secrets set \
    SUPABASE_URL=... \
    SUPABASE_SERVICE_ROLE_KEY=... \
    GEMINI_API_KEY=... \
    GOOGLE_APPLICATION_CREDENTIALS_JSON="$(cat nutri-sense-*.json)"
fly deploy
fly logs
```

The Dockerfile + `fly.toml` are configured to write the GCP credential
JSON to `/tmp/gcp.json` on boot. To wire that up, add to the Dockerfile
CMD (or a small entrypoint script):

```sh
echo "$GOOGLE_APPLICATION_CREDENTIALS_JSON" > /tmp/gcp.json
export GOOGLE_APPLICATION_CREDENTIALS=/tmp/gcp.json
exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 2
```

(Currently the Dockerfile runs uvicorn directly. If you pick a host that
needs the JSON-on-disk dance, swap the CMD to call the wrapper.)

### Render

1. In the Render dashboard, **New → Blueprint**, point at this repo.
2. Render reads `backend-api/render.yaml`, creates the service.
3. Set the four `sync: false` secrets in the Render dashboard
   (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`,
   `GOOGLE_APPLICATION_CREDENTIALS_JSON`).
4. First deploy runs automatically. Healthcheck: `/health`.
5. Custom domain: dashboard → settings → custom domain → add CNAME.

### Cloud Run

```bash
cd backend-api
gcloud config set project nutri-sense
gcloud builds submit --tag gcr.io/nutri-sense/nutrisense-backend
gcloud run deploy nutrisense-backend \
    --image gcr.io/nutri-sense/nutrisense-backend \
    --region asia-northeast3 \
    --platform managed \
    --allow-unauthenticated \
    --port 8000 \
    --set-secrets=SUPABASE_URL=supabase-url:latest,SUPABASE_SERVICE_ROLE_KEY=supabase-key:latest,GEMINI_API_KEY=gemini-key:latest \
    --service-account=nutrisense-backend@nutri-sense.iam.gserviceaccount.com
```

Cloud Run's native service-account binding lets you skip the
`GOOGLE_APPLICATION_CREDENTIALS` dance entirely — the service identity
already has Vision + Generative Language scopes.

## Env-var contract

The image expects the following at runtime; never bake any of them into
the image:

| Var | Required | Notes |
|---|---|---|
| `SUPABASE_URL` | yes | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Bypasses RLS — production-grade secret |
| `GEMINI_API_KEY` | yes | google-genai client key |
| `GOOGLE_APPLICATION_CREDENTIALS` (path) **or** `GOOGLE_APPLICATION_CREDENTIALS_JSON` (string) | yes | Vision API needs the service-account JSON. Cloud Run uses the runtime SA instead — neither var is set there. |
| `OCR_HIGH_CONFIDENCE_THRESHOLD` | no (default 0.85) | |
| `OCR_LOW_CONFIDENCE_THRESHOLD` | no (default 0.70) | |
| `ANALYSIS_RULES_VERSION` | no (default 1.0.0) | |
| `APP_ENV` | no | Set to `production` |
| `LOG_LEVEL` | no | `INFO` recommended in prod |

## Pre-flight checklist

Before flipping the mobile app's `EXPO_PUBLIC_BACKEND_API_URL` from the
Cloudflare quick-tunnel to a stable production URL:

- [ ] Pick a host (Fly / Render / Cloud Run) and document the choice in
      `portfolio-log.md`.
- [ ] Stand up the service in that host with all secrets set.
- [ ] Hit `<base>/health` and confirm 200.
- [ ] Run [`scripts/verify-supabase-state.py`](../../scripts/verify-supabase-state.py)
      from the deploy host (or a local shell with the same env) — 49/49
      should still pass.
- [ ] Run the backend pytest suite once locally with the production
      Supabase URL pointing at a non-prod project, then revert.
- [ ] Wire the new URL into `nutriSenseApp/.env` and TestFlight build.
- [ ] Update `docs/product/engineering-harness.md` to remove the
      Cloudflare quick-tunnel paragraph and document the new URL +
      rotation rule for the secrets.

## What this fixes (B004)

Before this pass, B004 was "production backend deployment target is not
decided" — the only documented path was a developer Cloudflare quick
tunnel that rotates URL on every restart. Now the **container image and
two host-specific configs are in the repo**, so the only remaining
decision is which host gets the credit-card. Every deploy path lists
the same env-var contract and points at the same `/health` endpoint.
