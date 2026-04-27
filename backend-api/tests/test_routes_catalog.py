"""
Route tests for GET /v1/supplements/catalog.

Covers:
  1. Auth rejection — no token → 401
  2. 200 happy path — returns items list and total
  3. category filter — passed through to service
  4. q filter — passed through to service
  5. Empty catalog — returns items=[], total=0
  6. 500 — service raises internal error

Service layer (get_catalog) is mocked; no Supabase calls made.
"""

from __future__ import annotations

from unittest.mock import patch

import pytest
from fastapi import HTTPException, status

from app.schemas.catalog import CatalogItem, CatalogListResponse

CATALOG_ENDPOINT = "/v1/supplements/catalog"


def _catalog_item(**overrides) -> CatalogItem:
    base = dict(
        catalog_id="00000001-0000-0000-0000-000000000001",
        name="Vitamin D",
        aliases=["vitamin d3", "cholecalciferol"],
        category="vitamin",
        unit="IU",
        duplicate_group="vitamin_d",
        timing_key="timing.with_largest_meal",
        tags=["fat-soluble", "bone-health"],
        reference_url="https://ods.od.nih.gov/factsheets/VitaminD-HealthProfessional/",
    )
    base.update(overrides)
    return CatalogItem(**base)


def _assert_error_shape(data: dict, expected_code: str) -> None:
    assert "error" in data
    err = data["error"]
    assert err.get("code") == expected_code
    assert "message" in err
    assert "details" in err


# ---------------------------------------------------------------------------
# Auth rejection
# ---------------------------------------------------------------------------


class TestCatalogAuthRejection:
    def test_no_token_returns_401(self, plain_client):
        resp = plain_client.get(CATALOG_ENDPOINT)
        assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Happy path
# ---------------------------------------------------------------------------


class TestCatalogHappyPath:
    @patch("app.api.routes.supplements.get_catalog")
    @patch("app.api.routes.supplements.get_supabase")
    def test_returns_200_with_items_and_total(self, mock_sb, mock_catalog, auth_client):
        items = [_catalog_item(), _catalog_item(catalog_id="00000001-0000-0000-0000-000000000002", name="Vitamin C")]
        mock_catalog.return_value = CatalogListResponse(items=items, total=2)
        resp = auth_client.get(CATALOG_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert "items" in body
        assert "total" in body
        assert body["total"] == 2
        assert len(body["items"]) == 2

    @patch("app.api.routes.supplements.get_catalog")
    @patch("app.api.routes.supplements.get_supabase")
    def test_item_has_all_fields(self, mock_sb, mock_catalog, auth_client):
        mock_catalog.return_value = CatalogListResponse(items=[_catalog_item()], total=1)
        resp = auth_client.get(CATALOG_ENDPOINT)
        item = resp.json()["items"][0]
        assert "catalog_id" in item
        assert "name" in item
        assert "aliases" in item
        assert "category" in item
        assert "unit" in item
        assert "duplicate_group" in item
        assert "timing_key" in item
        assert "tags" in item

    @patch("app.api.routes.supplements.get_catalog")
    @patch("app.api.routes.supplements.get_supabase")
    def test_empty_catalog_returns_zero(self, mock_sb, mock_catalog, auth_client):
        mock_catalog.return_value = CatalogListResponse(items=[], total=0)
        resp = auth_client.get(CATALOG_ENDPOINT)
        assert resp.status_code == 200
        assert resp.json()["total"] == 0
        assert resp.json()["items"] == []


# ---------------------------------------------------------------------------
# Query filters
# ---------------------------------------------------------------------------


class TestCatalogFilters:
    @patch("app.api.routes.supplements.get_catalog")
    @patch("app.api.routes.supplements.get_supabase")
    def test_category_filter_forwarded_to_service(self, mock_sb, mock_catalog, auth_client):
        mock_catalog.return_value = CatalogListResponse(items=[], total=0)
        auth_client.get(CATALOG_ENDPOINT, params={"category": "vitamin"})
        call_kwargs = mock_catalog.call_args
        assert call_kwargs is not None
        # category kwarg was passed
        _, kwargs = call_kwargs
        assert kwargs.get("category") == "vitamin"

    @patch("app.api.routes.supplements.get_catalog")
    @patch("app.api.routes.supplements.get_supabase")
    def test_q_filter_forwarded_to_service(self, mock_sb, mock_catalog, auth_client):
        mock_catalog.return_value = CatalogListResponse(items=[], total=0)
        auth_client.get(CATALOG_ENDPOINT, params={"q": "omega"})
        call_kwargs = mock_catalog.call_args
        _, kwargs = call_kwargs
        assert kwargs.get("q") == "omega"


# ---------------------------------------------------------------------------
# Error propagation
# ---------------------------------------------------------------------------


class TestCatalogErrors:
    @patch("app.api.routes.supplements.get_catalog")
    @patch("app.api.routes.supplements.get_supabase")
    def test_internal_error_returns_500(self, mock_sb, mock_catalog, auth_client):
        mock_catalog.side_effect = HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"error": {"code": "INTERNAL_ERROR", "message": "DB failed", "details": {}}},
        )
        resp = auth_client.get(CATALOG_ENDPOINT)
        assert resp.status_code == 500
        _assert_error_shape(resp.json(), "INTERNAL_ERROR")
