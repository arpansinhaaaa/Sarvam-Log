"""Unit tests: DATABASE_URL normalisation (plain Neon strings must just work)."""

from __future__ import annotations

from pydantic import ValidationError

from app.core.config import Settings
from app.db.session import _split_ssl_arg


def _url(value: str) -> str:
    # Bypass .env files: construct settings from explicit kwargs only.
    return Settings(_env_file=None, database_url=value).database_url


class TestDatabaseUrlNormalisation:
    def test_plain_postgresql_url_gets_asyncpg_driver(self):
        url = _url("postgresql://user:pass@ep-x.eu.aws.neon.tech/db?sslmode=require")
        assert url == "postgresql+asyncpg://user:pass@ep-x.eu.aws.neon.tech/db?sslmode=require"

    def test_postgres_scheme_gets_asyncpg_driver(self):
        url = _url("postgres://user:pass@host:5432/db")
        assert url == "postgresql+asyncpg://user:pass@host:5432/db"

    def test_explicit_asyncpg_url_unchanged(self):
        original = "postgresql+asyncpg://user:pass@host/db?sslmode=require"
        assert _url(original) == original

    def test_sqlite_url_unchanged(self):
        original = "sqlite+aiosqlite:///./dev.db"
        assert _url(original) == original

    def test_surrounding_whitespace_and_quotes_stripped(self):
        url = _url('  "postgresql://u:p@h/db"  ')
        assert url == "postgresql+asyncpg://u:p@h/db"

    def test_psycopg_form_converted(self):
        url = _url("postgresql+psycopg://user:pass@host/db")
        assert url == "postgresql+asyncpg://user:pass@host/db"


class TestChatCompletionBudget:
    def test_default_budget_covers_reasoning_plus_answer(self):
        # sarvam-105b reasons even with reasoning_effort=None, and reasoning
        # tokens share the max_tokens budget. At 1500 the model spent it all
        # on reasoning and returned empty content (finish_reason "length");
        # at 4000, 6 of 120 benchmark questions (dense evidence: privacy
        # policy, announcements) still ran out. The budget must exceed the
        # worst measured need.
        settings = Settings(_env_file=None)
        assert settings.chat_max_tokens >= 8000


class TestSslSplit:
    def test_sslmode_moves_to_connect_args(self):
        clean, args = _split_ssl_arg("postgresql+asyncpg://u:p@h/db?sslmode=require&x=1")
        assert args == {"ssl": "require"}
        assert "sslmode" not in clean
        assert "x=1" not in clean  # non-asyncpg parameters are dropped, not forwarded

    def test_neon_defaults_to_require(self):
        clean, args = _split_ssl_arg("postgresql+asyncpg://u:p@ep-x.eu.aws.neon.tech/db")
        assert args == {"ssl": "require"}
        assert clean == "postgresql+asyncpg://u:p@ep-x.eu.aws.neon.tech/db"

    def test_non_neon_without_sslmode_has_no_args(self):
        clean, args = _split_ssl_arg("postgresql+asyncpg://u:p@localhost/db")
        assert args == {}
        assert clean == "postgresql+asyncpg://u:p@localhost/db"

    def test_sqlite_untouched(self):
        url = "sqlite+aiosqlite:///./dev.db?x=1"
        assert _split_ssl_arg(url) == (url, {})

    def test_explicit_ssl_param_also_converted(self):
        clean, args = _split_ssl_arg("postgresql+asyncpg://u:p@h/db?ssl=require")
        assert args == {"ssl": "require"}
        assert "ssl" not in clean

    def test_libpq_parameters_never_reach_asyncpg(self):
        # The exact shape of a modern Neon connection string.
        clean, args = _split_ssl_arg(
            "postgresql+asyncpg://u:p@ep-x.eu.aws.neon.tech/db?sslmode=require&channel_binding=require"
        )
        assert args == {"ssl": "require"}
        assert clean == "postgresql+asyncpg://u:p@ep-x.eu.aws.neon.tech/db"

    def test_all_libpq_only_params_dropped(self):
        clean, args = _split_ssl_arg(
            "postgresql+asyncpg://u:p@h/db?sslmode=require&gssencmode=disable"
            "&sslrootcert=%2Fcerts%2Froot.pem&connect_timeout=10"
        )
        assert args == {"ssl": "require"}
        assert clean == "postgresql+asyncpg://u:p@h/db"

    def test_application_name_becomes_server_setting(self):
        clean, args = _split_ssl_arg(
            "postgresql+asyncpg://u:p@h/db?sslmode=require&application_name=sarvam-intelligence"
        )
        assert args == {
            "ssl": "require",
            "server_settings": {"application_name": "sarvam-intelligence"},
        }
        assert "application_name" not in clean
