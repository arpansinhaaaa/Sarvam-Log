"""Consistent API error responses.

Public errors never leak stack traces, SQL details, provider credentials or internal
infrastructure information. Diagnostic detail is logged server-side instead.
"""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


def error_response(code: str, message: str, status_code: int, request_id: str | None = None) -> JSONResponse:
    body: dict = {"error": {"code": code, "message": message}}
    if request_id:
        body["request_id"] = request_id
    return JSONResponse(status_code=status_code, content=body)


def install_error_handlers(app: FastAPI) -> None:  # pragma: no cover - wiring exercised via integration tests
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return error_response(exc.__class__.__name__.lower(), detail, exc.status_code, request_id)

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        first = exc.errors()[0] if exc.errors() else {}
        field = ".".join(str(p) for p in first.get("loc", [])[1:]) or "body"
        message = f"Invalid request: field '{field}' {first.get('msg', 'is invalid')}."
        return error_response("validation_error", message, 422, request_id)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        # Log the full detail server-side; return only a generic message.
        import logging

        logging.getLogger("sarvam_intelligence").exception(
            "Unhandled error on %s %s", request.method, request.url.path
        )
        request_id = getattr(request.state, "request_id", None)
        return error_response("internal_error", "An internal error occurred.", 500, request_id)
