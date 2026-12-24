"""Alembic environment: async engine driven by the app's DATABASE_URL setting.

Builds the engine with the app's own URL handling (app.db.session) so that
plain `postgresql://` Neon strings and `sslmode` parameters behave exactly
like they do in the application: asyncpg does not accept `sslmode` as a
keyword, so it is translated to its `ssl` connect argument here too.
"""

from __future__ import annotations

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.db.base import Base
from app.db import models  # noqa: F401  (register all tables on the metadata)
from app.db.session import _split_ssl_arg

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

# Never rely on the placeholder in alembic.ini; the app settings win.
config.set_main_option("sqlalchemy.url", settings.database_url)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    context.configure(
        url=settings.database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    url, connect_args = _split_ssl_arg(settings.database_url)
    connectable = create_async_engine(
        url,
        poolclass=pool.NullPool,
        connect_args=connect_args,
    )
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
