from __future__ import annotations

import os
import uuid
from dataclasses import dataclass

import pytest
from supabase import Client

from app.core.supabase import create_supabase_service_client

SUPABASE_TEST_URL_ENV = "SUPABASE_TEST_URL"
SUPABASE_TEST_SERVICE_ROLE_KEY_ENV = "SUPABASE_TEST_SERVICE_ROLE_KEY"


@dataclass(frozen=True)
class IntegrationConfig:
    url: str
    service_role_key: str


def get_integration_config() -> IntegrationConfig | None:
    url = os.getenv(SUPABASE_TEST_URL_ENV)
    key = os.getenv(SUPABASE_TEST_SERVICE_ROLE_KEY_ENV)
    if not url or not key:
        return None
    return IntegrationConfig(url=url, service_role_key=key)


def require_integration_config() -> IntegrationConfig:
    config = get_integration_config()
    if config is None:
        pytest.skip(
            "integration requires SUPABASE_TEST_URL and SUPABASE_TEST_SERVICE_ROLE_KEY"
        )
    return config


def create_integration_client() -> Client:
    config = require_integration_config()
    return create_supabase_service_client(config.url, config.service_role_key)


def make_test_email(prefix: str = "integration") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}@example.test"
