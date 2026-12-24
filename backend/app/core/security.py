"""Admin authentication.

Administrative endpoints require a token supplied by the backend's secret
configuration. The token is compared in constant time and is never exposed to the
frontend bundle.
"""

from __future__ import annotations

import hmac
import secrets

from fastapi import Header, HTTPException, status

from app.core.config import settings


class AdminAuthError(HTTPException):
    def __init__(self, detail: str) -> None:
        super().__init__(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def _extract_token(authorization: str | None, x_admin_token: str | None) -> str:
    if x_admin_token:
        return x_admin_token
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return ""


async def require_admin(
    authorization: str | None = Header(default=None),
    x_admin_token: str | None = Header(default=None),
) -> None:
    """FastAPI dependency guarding /api/admin/* routes.

    Raises 503 when no admin token is configured (admin surface intentionally
    disabled), 401 on a missing or invalid token.
    """
    if not settings.admin_api_token:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Administrative access is not configured on this deployment.",
        )
    supplied = _extract_token(authorization, x_admin_token)
    if not supplied or not hmac.compare_digest(supplied.encode(), settings.admin_api_token.encode()):
        # Uniform message for missing and invalid tokens; do not reveal which failed.
        raise AdminAuthError("Valid administrator authentication required.")


def generate_admin_token() -> str:
    """Generate a strong admin token for operators (helper, not called at runtime)."""
    return secrets.token_urlsafe(32)
