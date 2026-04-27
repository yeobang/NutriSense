"""
Standard error response helpers matching docs/product/api-contracts.md.

All error responses use the shape:
  {
    "error": {
      "code": "MACHINE_READABLE_CODE",
      "message": "Human-readable description (not shown to users verbatim)",
      "details": {}
    }
  }

Mobile clients switch on `code`, not `message`.
Use these helpers everywhere instead of bare HTTPException to keep the
error shape consistent across all endpoints.
"""

from __future__ import annotations

from fastapi import HTTPException, status


def _error_body(code: str, message: str, details: dict | None = None) -> dict:
    return {"error": {"code": code, "message": message, "details": details or {}}}


def http_error(
    status_code: int,
    code: str,
    message: str,
    details: dict | None = None,
) -> HTTPException:
    """Generic structured error."""
    return HTTPException(status_code=status_code, detail=_error_body(code, message, details))


# ---------------------------------------------------------------------------
# Pre-built common errors
# ---------------------------------------------------------------------------

def not_found(resource: str = "Resource") -> HTTPException:
    return http_error(
        status.HTTP_404_NOT_FOUND,
        "NOT_FOUND",
        f"{resource} not found",
    )


def forbidden() -> HTTPException:
    return http_error(
        status.HTTP_403_FORBIDDEN,
        "FORBIDDEN",
        "You do not have permission to access this resource",
    )


def conflict(code: str, message: str) -> HTTPException:
    return http_error(status.HTTP_409_CONFLICT, code, message)


def unprocessable(code: str, message: str) -> HTTPException:
    return http_error(status.HTTP_422_UNPROCESSABLE_ENTITY, code, message)


def bad_gateway(code: str, message: str) -> HTTPException:
    return http_error(status.HTTP_502_BAD_GATEWAY, code, message)


def internal_error(message: str = "Unexpected server error") -> HTTPException:
    return http_error(status.HTTP_500_INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", message)
