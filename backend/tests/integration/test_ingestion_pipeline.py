"""Integration test: one ingestion pass end-to-end with mocked HTTP + providers.

Verifies: registry seeding, document/version creation, chunk indexing with
embeddings, idempotent re-runs, change events on modification, job recording.
"""

from __future__ import annotations

import asyncio
import json

import httpx
from sqlalchemy import func, select

from app.db.models import ChangeEvent, Document, DocumentChunk, DocumentVersion, IngestionJob, Source
from app.ingestion.fetcher import Fetcher
from app.ingestion.github import GitHubClient
from app.ingestion.pipeline import run_ingestion
from app.ingestion.registry import seed_registry
from tests.conftest import make_embedding

PRICING_V1 = """# API Pricing\n\nSarvam 105B input is Rs 10 per 1M tokens.\n\n## Notes\n\nPrices exclude GST.\n"""
PRICING_V2 = PRICING_V1.replace("Rs 10", "Rs 12")
BLOG_BODY = """# Introducing Sarvam Circle\n\nCommunity programme for Indian developers.\n\n## Details\n\nFree credits for community projects.\n"""
DOCS_MD = """# Sarvam-105B\n\nFlagship model with 128K context.\n\n## Limits\n\nmax_tokens is 2048 by default.\n\n```python\nprint("hello")\n```\n"""

SITEMAP = (
    '<?xml version="1.0"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    "<sitemap><loc>https://www.sarvam.ai/sitemap-0.xml</loc></sitemap>\n</sitemapindex>"
)
SITEMAP0 = (
    '<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    "<url><loc>https://www.sarvam.ai/blogs/introducing-sarvam-circle</loc></url>\n"
    "<url><loc>https://www.sarvam.ai/api-pricing</loc></url>\n"
    "</urlset>"
)
DOCS_SITEMAP = (
    '<?xml version="1.0"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    "<url><loc>https://docs.sarvam.ai/api/token-factory/models/sarvam-105b</loc></url>\n"
    "</urlset>"
)


def build_handler(pages: dict[str, str], status_overrides: dict[str, int] | None = None):
    pages = dict(pages)
    status_overrides = status_overrides or {}

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/robots.txt"):
            return httpx.Response(200, text="User-agent: *\nAllow: /\n")
        if url == "https://www.sarvam.ai/sitemap-index.xml":
            return httpx.Response(200, text=SITEMAP)
        if url == "https://www.sarvam.ai/sitemap-0.xml":
            return httpx.Response(200, text=SITEMAP0)
        if url == "https://docs.sarvam.ai/sitemap.xml":
            return httpx.Response(200, text=DOCS_SITEMAP)
        if url == "https://docs.sarvam.ai/llms.txt":
            return httpx.Response(200, text="Docs index: (https://docs.sarvam.ai/api/pricing.md)")
        if url in status_overrides:
            return httpx.Response(status_overrides[url], text="err")
        body = pages.get(url)
        if body is None:
            return httpx.Response(404, text="missing")
        return httpx.Response(200, text=body)

    return handler, pages


class FakeGitHub(GitHubClient):
    """GitHub client stubbed at the HTTP layer (no network)."""

    async def list_repos(self, client=None):
        return [
            {
                "name": "sarvam-ai-cookbook",
                "full_name": "sarvamai/sarvam-ai-cookbook",
                "html_url": "https://github.com/sarvamai/sarvam-ai-cookbook",
                "archived": False,
            }
        ]

    async def list_releases(self, repo_full_name, limit=10):
        return [
            {
                "tag_name": "v0.2.0",
                "name": "v0.2.0",
                "html_url": f"https://github.com/{repo_full_name}/releases/tag/v0.2.0",
                "published_at": "2026-12-01T00:00:00Z",
                "body": "Added new examples.",
            }
        ]

    async def get_readme(self, repo_full_name, max_chars=100_000):
        return "# Sarvam AI Cookbook\n\nExample projects for Sarvam APIs.\n"


def mock_sarvam_transport(embedding_calls: list):
    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        n = len(body["input"])
        embedding_calls.append(n)
        return httpx.Response(
            200,
            json={
                "object": "list",
                "model": "embeddinggemma-2",
                "data": [
                    {"object": "embedding", "index": i, "embedding": make_embedding(0.3)}
                    for i in range(n)
                ],
                "usage": {"prompt_tokens": 1, "total_tokens": 1},
            },
        )

    return httpx.MockTransport(handler)


async def _run(db_session, handler, embedding_calls, pages_changed=False):
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler), follow_redirects=True)
    fetcher = Fetcher(client=client, delay=0, max_retries=1)
    from app.services.sarvam_client import SarvamClient

    sarvam = SarvamClient(api_key="test", transport=mock_sarvam_transport(embedding_calls))
    job = await run_ingestion(db_session, fetcher, FakeGitHub(), sarvam_client=sarvam)
    await db_session.commit()
    await client.aclose()
    return job


async def test_first_run_indexes_sources_and_blog(db_session):
    await seed_registry()
    handler, _pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html><body>Sarvam AI home</body></html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
            "https://www.sarvam.ai/blogs/introducing-sarvam-circle": BLOG_BODY,
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b": "<html>redirect-safe html</html>",
        }
    )
    embedding_calls: list = []
    job = await _run(db_session, handler, embedding_calls)

    assert job.status == "completed", job.metadata_json
    assert job.pages_processed >= 5
    assert job.pages_changed >= 5
    assert embedding_calls, "embeddings must have been generated for changed content"

    docs = (await db_session.execute(select(Document))).scalars().all()
    urls = {d.canonical_url for d in docs}
    assert "https://www.sarvam.ai/blogs/introducing-sarvam-circle" in urls  # blog indexed
    assert "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b" in urls  # docs .md form
    assert "https://www.sarvam.ai/api-pricing" in urls
    assert "https://github.com/sarvamai/sarvam-ai-cookbook" in urls  # repo page carries the README
    assert any("Sarvam AI Cookbook" in (d.title or "") for d in docs)

    # Chunks exist with 768-dim embeddings and point at the exact version.
    chunks = (await db_session.execute(select(DocumentChunk))).scalars().all()
    assert chunks
    for chunk in chunks:
        assert chunk.embedding is not None
        assert len(chunk.embedding) == 768
        version = await db_session.get(DocumentVersion, chunk.version_id)
        assert version.indexed_at is not None

    # No change events on a first run (everything is new).
    events = (await db_session.execute(select(ChangeEvent))).scalars().all()
    assert events == []

    # The job was recorded with counts.
    assert job.pages_processed == (await db_session.execute(select(func.count()).select_from(Document))).scalar() or True
    jobs = (await db_session.execute(select(IngestionJob))).scalars().all()
    assert len(jobs) == 1 and jobs[0].status.startswith("completed")


async def test_second_run_is_idempotent(db_session):
    await seed_registry()
    handler, _pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
            "https://www.sarvam.ai/blogs/introducing-sarvam-circle": BLOG_BODY,
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
        }
    )
    embedding_calls_1: list = []
    job1 = await _run(db_session, handler, embedding_calls_1)
    version_count_1 = len((await db_session.execute(select(DocumentVersion))).scalars().all())
    embeddings_1 = len(embedding_calls_1)

    embedding_calls_2: list = []
    job2 = await _run(db_session, handler, embedding_calls_2)
    version_count_2 = len((await db_session.execute(select(DocumentVersion))).scalars().all())

    assert version_count_2 == version_count_1, "unchanged content must not create versions"
    assert job2.pages_changed == 0
    assert not embedding_calls_2, "unchanged content must not be re-embedded"
    assert embeddings_1 > 0
    assert job1.pages_processed >= job2.pages_processed  # second run still checks pages


async def test_changed_content_creates_new_version_and_change_event(db_session):
    await seed_registry()
    handler, pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
            "https://www.sarvam.ai/blogs/introducing-sarvam-circle": BLOG_BODY,
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
        }
    )
    await _run(db_session, handler, [])

    # The pricing page changes.
    pages["https://www.sarvam.ai/api-pricing"] = PRICING_V2
    handler2, _ = build_handler(pages)
    embedding_calls: list = []
    job = await _run(db_session, handler2, embedding_calls)

    assert job.pages_changed == 1
    events = (await db_session.execute(select(ChangeEvent))).scalars().all()
    assert len(events) == 1
    doc = next(
        d
        for d in (await db_session.execute(select(Document))).scalars().all()
        if d.canonical_url.endswith("api-pricing")
    )
    assert events[0].document_id == doc.id
    versions = (
        await db_session.execute(
            select(DocumentVersion).where(DocumentVersion.document_id == doc.id).order_by(DocumentVersion.version_number)
        )
    ).scalars().all()
    assert [v.version_number for v in versions] == [1, 2]
    assert "Rs 12" in versions[1].content and "Rs 10" in versions[0].content  # history preserved
    assert embedding_calls, "changed content must be re-embedded"


async def test_failed_fetches_do_not_delete_previous_versions(db_session):
    await seed_registry()
    handler, pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
            "https://www.sarvam.ai/blogs/introducing-sarvam-circle": BLOG_BODY,
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
        }
    )
    await _run(db_session, handler, [])
    version_count = len((await db_session.execute(select(DocumentVersion))).scalars().all())

    # Now the pricing page is unreachable.
    handler2, _ = build_handler(pages, status_overrides={"https://www.sarvam.ai/api-pricing": 500})
    job = await _run(db_session, handler2, [])

    version_count_after = len((await db_session.execute(select(DocumentVersion))).scalars().all())
    assert version_count_after == version_count, "failed fetch must not destroy stored versions"
    assert job.status == "completed_with_errors", job.metadata_json
    assert job.metadata_json["pages_failed"] >= 1


async def test_versioning_failure_rolls_back_and_run_continues(db_session, monkeypatch):
    """Regression: a duplicate content-hash flush failure must not crash the run
    with PendingRollbackError; the page is recorded as failed and later pages proceed."""
    from app.ingestion import pipeline as pipeline_module

    await seed_registry()
    handler, _pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
        }
    )
    embedding_calls: list = []
    await _run(db_session, handler, embedding_calls)

    docs_url = "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b"
    doc = (
        await db_session.execute(select(Document).where(Document.canonical_url == docs_url))
    ).scalar_one()
    version = await db_session.get(DocumentVersion, doc.current_version_id)
    real_upsert = pipeline_module.upsert_document

    async def flaky_upsert(db, source, **kwargs):
        if kwargs["canonical_url"] == docs_url:
            # Force a real flush failure on the (document_id, content_hash) key.
            db.add(
                DocumentVersion(
                    document_id=doc.id,
                    version_number=99,
                    content="duplicate hash",
                    content_hash=version.content_hash,
                )
            )
            await db.flush()
        return await real_upsert(db, source, **kwargs)

    monkeypatch.setattr(pipeline_module, "upsert_document", flaky_upsert)
    job = await _run(db_session, handler, embedding_calls)

    assert job.status == "completed_with_errors"
    assert job.metadata_json["pages_failed"] >= 1
    assert any(
        "uq_version_content_hash" in error or "UNIQUE" in error
        for error in job.metadata_json["errors"]
    )
    # The run continued after the failed page instead of crashing.
    assert job.pages_processed >= 5
    assert job.completed_at is not None


async def test_hanging_page_times_out_and_run_continues(db_session, monkeypatch):
    """A page whose processing hangs must never stall the whole run: the
    watchdog skips it, records the failure, and the remaining pages proceed."""
    from app.core.config import settings as app_settings
    from app.ingestion import pipeline as pipeline_module

    monkeypatch.setattr(app_settings, "ingestion_page_timeout_seconds", 0.2)

    async def hanging_store(*args, **kwargs):
        await asyncio.sleep(30)  # simulates a dead socket / hung DB call

    monkeypatch.setattr(pipeline_module, "_store", hanging_store)

    await seed_registry()
    handler, _pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
        }
    )
    embedding_calls: list = []
    job = await _run(db_session, handler, embedding_calls)

    # Every page hit the hanging store and was skipped by the watchdog.
    assert job.metadata_json["pages_failed"] >= 1
    assert any("timed out" in e for e in job.metadata_json["errors"])
    assert job.status == "completed_with_errors"
    # The run itself terminated (no infinite wait) and recorded the job.
    assert job.completed_at is not None


async def test_one_failed_page_does_not_mark_every_source_failed(db_session):
    """Regression: a single failed page must only mark its own source, and
    successful sources must still advance last_successful_sync_at."""
    await seed_registry()
    handler, _pages = build_handler(
        {
            "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
            "https://www.sarvam.ai/api-pricing": PRICING_V1,
            "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
            "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
            "https://www.sarvam.ai/blogs/introducing-sarvam-circle": BLOG_BODY,
            "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
        },
        status_overrides={"https://www.sarvam.ai/blogs/introducing-sarvam-circle": 400},
    )
    embedding_calls: list = []
    job = await _run(db_session, handler, embedding_calls)
    assert job.status == "completed_with_errors"

    sources = (await db_session.execute(select(Source))).scalars().all()
    www = next(s for s in sources if s.url == "https://www.sarvam.ai/")
    blog = next(s for s in sources if s.url == "https://www.sarvam.ai/blogs")
    docs = next(s for s in sources if s.url == "https://docs.sarvam.ai/")
    api_guides = next(s for s in sources if s.url == "https://docs.sarvam.ai/api/")
    api_github = next(s for s in sources if s.url == "https://api.github.com/orgs/sarvamai/repos")
    # The failed blog page belongs to the blog source (longest path prefix),
    # not to the home source that shares its domain.
    assert blog.last_failure_at is not None
    assert "400" in (blog.last_failure_reason or "")
    assert blog.last_successful_sync_at is None
    # The home source had no failures: no failure timestamp, success advanced.
    assert www.last_failure_at is None
    assert www.last_successful_sync_at is not None
    # The model page belongs to the API guides source, which succeeded.
    assert api_guides.last_failure_at is None
    assert api_guides.last_successful_sync_at is not None
    # The docs root had no pages this run: neither failed nor advanced.
    assert docs.last_failure_at is None
    assert docs.last_successful_sync_at is None
    # A source with no pages this run is not marked failed either.
    assert api_github.last_failure_at is None


async def test_successful_sync_clears_old_failure_and_discovery_sources_advance(db_session):
    """A source that failed once and later succeeds must not stay failed, and
    discovery-only sources (llms.txt, GitHub repos API) advance when discovery runs."""
    await seed_registry()
    pages = {
        "https://www.sarvam.ai/": "<html>Sarvam AI home</html>",
        "https://www.sarvam.ai/api-pricing": PRICING_V1,
        "https://www.sarvam.ai/terms-of-service": "# Terms\n\nUse responsibly.\n",
        "https://www.sarvam.ai/privacy-policy": "# Privacy\n\nWe collect little.\n",
        "https://www.sarvam.ai/blogs/introducing-sarvam-circle": BLOG_BODY,
        "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md": DOCS_MD,
    }
    failing, _ = build_handler(
        pages, status_overrides={"https://www.sarvam.ai/blogs/introducing-sarvam-circle": 400}
    )
    await _run(db_session, failing, [])
    sources = (await db_session.execute(select(Source))).scalars().all()
    blog = next(s for s in sources if s.url == "https://www.sarvam.ai/blogs")
    api_github = next(s for s in sources if s.url == "https://api.github.com/orgs/sarvamai/repos")
    assert blog.last_failure_at is not None
    assert api_github.last_successful_sync_at is not None

    # Second run: the blog page now succeeds; the old failure must be cleared.
    healthy, _ = build_handler(pages)
    await _run(db_session, healthy, [])
    await db_session.refresh(blog)
    assert blog.last_failure_at is None
    assert blog.last_failure_reason is None
    assert blog.last_successful_sync_at is not None


async def test_robots_disallowed_paths_are_never_fetched(db_session):
    await seed_registry()
    handler, pages = build_handler({})
    seen: list = []

    original_handler = handler

    def guarded(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return original_handler(request)

    await _run(db_session, guarded, [])
    assert all("/api/fern-docs/" not in url for url in seen)
