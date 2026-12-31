"""Unit tests: the PostgreSQL browse SQL path compiles (window counts + regex)."""

from __future__ import annotations

from sqlalchemy.dialects import postgresql

from app.db.repositories import browse


class _FakeDialect:
    name = "postgresql"


class _FakeBind:
    dialect = _FakeDialect()


class _FakeResult:
    def all(self):
        return []


class _FakeSession:
    bind = _FakeBind()

    def __init__(self) -> None:
        self.statements = []

    async def execute(self, stmt):
        self.statements.append(stmt)
        return _FakeResult()


async def test_list_models_postgres_branch_compiles_window_count():
    db = _FakeSession()
    page = await browse.list_models(db, 1, 20)
    assert page.items == []
    assert page.meta.total == 0
    sql = str(db.statements[0].compile(dialect=postgresql.dialect()))
    assert "count(*) OVER ()" in sql
    assert "~" in sql


async def test_list_apis_postgres_branch_compiles_window_count():
    db = _FakeSession()
    page = await browse.list_apis(db, 1, 20)
    assert page.items == []
    assert page.meta.total == 0
    sql = str(db.statements[0].compile(dialect=postgresql.dialect()))
    assert "count(*) OVER ()" in sql


async def test_list_updates_postgres_search_compiles():
    db = _FakeSession()
    page = await browse.list_updates(db, 1, 20, "all", "model docs")
    assert page.items == []
    assert page.meta.total == 0
    sql = str(db.statements[0].compile(dialect=postgresql.dialect()))
    assert "count(*) OVER ()" in sql
    assert "replace(" in sql.lower()
