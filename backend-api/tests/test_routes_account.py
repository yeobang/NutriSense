"""
Route tests for B015 + B016 account surfaces.

B015 (account_service): the export + delete service layer is patched at
the route module to keep the test hermetic — no Supabase or auth-admin
calls are issued from the tests themselves.

B016 (consent_service): the consent + audit routes are likewise patched.
The interesting bits checked here:
  - POST /v1/account/consents captures ip + user-agent from the request,
    NOT from the request body (legal traceability rule).
  - GET endpoints return list responses sorted newest-first by the service
    (the service contract; the route just maps).
"""

from __future__ import annotations

from datetime import datetime, timezone
from unittest.mock import patch


CONSENTS_ENDPOINT = "/v1/account/consents"
AUDIT_ENDPOINT = "/v1/account/audit/profile"
EXPORT_ENDPOINT = "/v1/account/export"
DELETE_ENDPOINT = "/v1/account"

MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"


# ---------------------------------------------------------------------------
# B015 — account export + delete
# ---------------------------------------------------------------------------


class TestAccountExport:
    @patch("app.api.routes.account.export_account_data")
    def test_export_returns_collected_tables(self, mock_export, auth_client):
        mock_export.return_value = {
            "exported_at": "2026-05-12T00:00:00Z",
            "schema_version": 1,
            "user_id": MOCK_USER_ID,
            "tables": {"profiles": [{"id": MOCK_USER_ID}], "supplement_logs": []},
        }
        resp = auth_client.get(EXPORT_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert body["schema_version"] == 1
        assert body["user_id"] == MOCK_USER_ID
        assert "profiles" in body["tables"]
        # Browser-style fallback: every export carries a download filename.
        assert "attachment" in resp.headers.get("content-disposition", "").lower()
        mock_export.assert_called_once()
        kwargs = mock_export.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID


class TestAccountDelete:
    @patch("app.api.routes.account.delete_account")
    def test_delete_returns_204_after_admin_call(self, mock_delete, auth_client):
        mock_delete.return_value = None
        resp = auth_client.delete(DELETE_ENDPOINT)
        assert resp.status_code == 204
        # Body is empty per 204.
        assert resp.content == b""
        mock_delete.assert_called_once()
        kwargs = mock_delete.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID


# ---------------------------------------------------------------------------
# B016 — consent record + list
# ---------------------------------------------------------------------------


def _consent_row(**overrides):
    row = {
        "id": "00000000-0000-0000-0000-000000000099",
        "user_id": MOCK_USER_ID,
        "scope": "terms_of_service",
        "version": "tos-v3",
        "action": "accepted",
        "recorded_at": datetime(2026, 5, 12, tzinfo=timezone.utc).isoformat(),
        "ip_address": "127.0.0.1",
        "user_agent": "test-agent/1.0",
    }
    row.update(overrides)
    return row


class TestConsentRecord:
    @patch("app.api.routes.account.record_consent")
    def test_post_records_ip_and_user_agent_from_request(
        self, mock_record, auth_client
    ):
        mock_record.return_value = _consent_row()
        resp = auth_client.post(
            CONSENTS_ENDPOINT,
            json={
                "scope": "terms_of_service",
                "version": "tos-v3",
                # action defaults to 'accepted'
            },
            headers={"user-agent": "PyTest-Client/9.9"},
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["scope"] == "terms_of_service"
        assert body["action"] == "accepted"

        # Critical assertion: the route captured user-agent FROM the request,
        # not from the body. Even though body has no user_agent field, the
        # service is called with the header value.
        mock_record.assert_called_once()
        kwargs = mock_record.call_args.kwargs
        assert kwargs["user_id"] == MOCK_USER_ID
        assert kwargs["scope"] == "terms_of_service"
        assert kwargs["version"] == "tos-v3"
        assert kwargs["action"] == "accepted"
        assert kwargs["user_agent"] == "PyTest-Client/9.9"
        # TestClient's default ip is "testclient" — assert it's a string,
        # not None, so the route is wiring something through.
        assert kwargs["ip_address"] is not None

    @patch("app.api.routes.account.record_consent")
    def test_withdrawal_is_accepted_as_a_separate_action(
        self, mock_record, auth_client
    ):
        mock_record.return_value = _consent_row(action="withdrawn")
        resp = auth_client.post(
            CONSENTS_ENDPOINT,
            json={
                "scope": "marketing_email",
                "version": "marketing-v1",
                "action": "withdrawn",
            },
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["action"] == "withdrawn"
        kwargs = mock_record.call_args.kwargs
        assert kwargs["action"] == "withdrawn"

    def test_unknown_scope_returns_422(self, auth_client):
        # Pydantic CHECK on ConsentScope literal rejects unknown vocab.
        resp = auth_client.post(
            CONSENTS_ENDPOINT,
            json={"scope": "not_a_real_scope", "version": "x"},
        )
        assert resp.status_code == 422

    def test_empty_version_returns_422(self, auth_client):
        resp = auth_client.post(
            CONSENTS_ENDPOINT,
            json={"scope": "terms_of_service", "version": ""},
        )
        assert resp.status_code == 422


class TestConsentList:
    @patch("app.api.routes.account.list_consents")
    def test_returns_history_in_service_order(self, mock_list, auth_client):
        rows = [
            _consent_row(action="withdrawn"),
            _consent_row(version="tos-v2"),
        ]
        mock_list.return_value = rows
        resp = auth_client.get(CONSENTS_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["records"]) == 2
        assert body["records"][0]["action"] == "withdrawn"
        assert body["records"][1]["version"] == "tos-v2"

    @patch("app.api.routes.account.list_consents")
    def test_empty_history_returns_empty_array(self, mock_list, auth_client):
        mock_list.return_value = []
        resp = auth_client.get(CONSENTS_ENDPOINT)
        assert resp.status_code == 200
        assert resp.json() == {"records": []}


class TestProfileAuditList:
    @patch("app.api.routes.account.list_profile_audit")
    def test_returns_diff_rows(self, mock_list, auth_client):
        mock_list.return_value = [
            {
                "id": "00000000-0000-0000-0000-000000000100",
                "user_id": MOCK_USER_ID,
                "field": "conditions",
                "old_value": ["high_bp"],
                "new_value": ["high_bp", "diabetes"],
                "changed_at": datetime(2026, 5, 12, tzinfo=timezone.utc).isoformat(),
                "source": "trigger",
            },
        ]
        resp = auth_client.get(AUDIT_ENDPOINT)
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["records"]) == 1
        rec = body["records"][0]
        assert rec["field"] == "conditions"
        # JSONB arrays survive end-to-end (not joined to strings).
        assert rec["old_value"] == ["high_bp"]
        assert rec["new_value"] == ["high_bp", "diabetes"]
        assert rec["source"] == "trigger"
