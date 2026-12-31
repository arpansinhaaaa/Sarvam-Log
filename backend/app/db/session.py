"""Async database session management.

Safe connection handling: short-lived sessions, one engine per process,
SQLite-friendly pragmas for local dev/tests.

PostgreSQL URLs: modern providers (Neon and others) append libpq-style query
parameters such as `sslmode=require` and `channel_binding=require`. asyncpg
is not libpq and rejects unknown keywords, so the query string is reduced to
what asyncpg supports:

- `sslmode` / `ssl`    -> translated to asyncpg's `ssl` connect argument.
- `application_name`   -> translated to asyncpg's `server_settings`.
- everything else      -> dropped (keys logged at DEBUG level; never values).
- Neon hosts require SSL, so `require` is applied automatically when a
  neon.tech URL carries no ssl parameter.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from urllib.parse import parse_qs, urlparse, urlunparse

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings

logger = logging.getLogger("sarvam_intelligence.db")

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def _split_ssl_arg(url: str) -> tuple[str, dict]:
    """Return (url without unsupported query params, asyncpg connect_args)."""
    if not url.startswith(("postgresql://", "postgresql+")):
        return url, {}

    parsed = urlparse(url)
    params = {k: v[0] for k, v in parse_qs(parsed.query).items()}

    # SSL mode -> asyncpg `ssl` argument.
    mode = params.pop("sslmode", None) or params.pop("ssl", None)
    if not mode and parsed.netloc.lower().endswith("neon.tech"):
        mode = "require"  # Neon requires SSL even when the URL omits it.

    # application_name -> asyncpg server_settings.
    connect_args: dict = {}
    application_name = params.pop("application_name", None)
    if application_name:
        connect_args["server_settings"] = {"application_name": application_name}

    # Everything left is libpq-only (channel_binding, gssencmode, sslrootcert,
    # connect_timeout, ...). asyncpg cannot accept these; TLS is already
    # enforced through the ssl argument above. Drop them, logging keys only.
    if params:
        logger.debug(
            "Dropping libpq-only URL parameters (not supported by asyncpg): %s",
            ", ".join(sorted(params)),
        )

    if mode:
        connect_args["ssl"] = mode

    # Rebuild the URL without any query parameters.
    cleaned = urlunparse((parsed.scheme, parsed.netloc, parsed.path, "", "", ""))
    return cleaned, connect_args


def create_engine(database_url: str | None = None) -> AsyncEngine:
    url = database_url or settings.database_url
    url, postgres_ssl_args = _split_ssl_arg(url)
    is_sqlite = url.startswith("sqlite")
    connect_args: dict = {"timeout": 15} if is_sqlite else postgres_ssl_args
    engine_kwargs: dict = {
        "echo": settings.db_echo,
        "pool_pre_ping": True,
        "connect_args": connect_args,
    }
    if not is_sqlite:
        # Serverless (Vercel Fluid compute): keep the per-instance pool small so
        # many warm instances do not exhaust Neon's connection limit, while
        # still allowing two concurrent requests on one instance. The direct
        # Neon URL is used; no PgBouncer pooler is required.
        engine_kwargs["pool_size"] = 2
        engine_kwargs["max_overflow"] = 0
    engine = create_async_engine(url, **engine_kwargs)
    if url.startswith("sqlite"):
        # Fast writes for dev/test; production is PostgreSQL.
        @event.listens_for(engine.sync_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _record):  # pragma: no cover
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


def get_engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = create_engine()
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    global _session_factory
    if _session_factory is None:
        _session_factory = async_sessionmaker(
            get_engine(), expire_on_commit=False, autoflush=False
        )
    return _session_factory


async def get_db() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency: one session per request, always closed."""
    factory = get_session_factory()
    async with factory() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


async def check_database(db: AsyncSession) -> bool:
    try:
        await db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


async def dispose_engine() -> None:
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _session_factory = None
