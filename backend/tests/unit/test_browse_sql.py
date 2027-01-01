"""Unit tests: the browse list queries compile and filter as intended."""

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


async def test_list_models_filters_model_pages_and_compiles():
    db = _FakeSession()
    page = await browse.list_models(db, 1, 20)
    assert page.items == []
    assert page.meta.total == 0
    sql = str(
        db.statements[0].compile(
            dialect=postgresql.dialect(), compile_kwargs={"literal_binds": True}
        )
    )
    assert "documents.canonical_url ILIKE" in sql
    assert "%/models/%" in sql


async def test_list_apis_filters_api_pages_and_compiles():
    db = _FakeSession()
    page = await browse.list_apis(db, 1, 20)
    assert page.items == []
    assert page.meta.total == 0
    sql = str(db.statements[0].compile(dialect=postgresql.dialect()))
    assert "documents.current_version_id = document_versions.id" in sql
    assert "ORDER BY documents.updated_at DESC" in sql


async def test_list_updates_postgres_search_compiles():
    db = _FakeSession()
    page = await browse.list_updates(db, 1, 20, "all", "model docs")
    assert page.items == []
    assert page.meta.total == 0
    sql = str(db.statements[0].compile(dialect=postgresql.dialect()))
    assert "count(*) OVER ()" in sql
    assert "replace(" in sql.lower()
    # Website/SEO pages are excluded by default.
    assert "documents.category !=" in sql
    # Newest effective date first: publication date when known, else last change.
    assert "coalesce(" in sql.lower()
    assert "DESC" in sql
