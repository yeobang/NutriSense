from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    # ---------------------------------------------------------------------------
    # Google Cloud Vision
    # ---------------------------------------------------------------------------
    # Path to service account JSON key (or set GOOGLE_APPLICATION_CREDENTIALS env var).
    google_application_credentials: str = ""

    # ---------------------------------------------------------------------------
    # Supabase — server-side only.
    # The service_role key MUST NEVER be exposed to the mobile app.
    # ---------------------------------------------------------------------------
    supabase_url: str
    supabase_service_role_key: str

    # ---------------------------------------------------------------------------
    # OCR confidence thresholds (env-configurable; defaults per engine-rules.md)
    # ---------------------------------------------------------------------------
    ocr_high_confidence_threshold: float = 0.85   # >= this: high confidence
    ocr_low_confidence_threshold: float = 0.70    # < this: low confidence, force review

    # ---------------------------------------------------------------------------
    # Analysis rules version
    # Must match a file at backend-api/app/analysis/rules/<version>.json.
    # See docs/product/engine-rules.md — rules_version source decision.
    # Changing this env var changes which rules are applied to new runs.
    # Existing runs retain their original rules_version (reproducibility guarantee).
    # ---------------------------------------------------------------------------
    analysis_rules_version: str = "1.0.0"

    # ---------------------------------------------------------------------------
    # Anthropic — Claude API for POST /v1/ai/explain (Stage 5).
    # Get key: https://console.anthropic.com/settings/keys
    # ---------------------------------------------------------------------------
    anthropic_api_key: str = ""

    # ---------------------------------------------------------------------------
    # Gemini — primary VLM for OCR extraction (Stage 1+2 combined).
    # Free tier: 1,500 req/day. Get key: https://aistudio.google.com/apikey
    # If not set, falls back to Google Cloud Vision + regex pipeline.
    # ---------------------------------------------------------------------------
    gemini_api_key: str = ""

    # ---------------------------------------------------------------------------
    # CORS
    # ---------------------------------------------------------------------------
    cors_origins: str = "*"

    # ---------------------------------------------------------------------------
    # App
    # ---------------------------------------------------------------------------
    app_env: str = "development"   # development | production
    log_level: str = "INFO"


settings = Settings()
