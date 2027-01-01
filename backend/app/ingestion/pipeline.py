"""Ingestion pipeline orchestration.

One run:
1. Loads active source registry entries.
2. Discovers candidate URLs (sitemaps, docs llms.txt, GitHub API).
3. For each candidate (capped, robots-checked, allowlisted):
   fetch -> extract -> canonicalise -> hash -> version (skip unchanged) ->
   chunk -> embed -> index.
4. Records an ingestion job with pages processed/changed and per-source
   timestamps; failures are logged and recorded, never silent.

The database is the source of truth. Re-running is safe: unchanged content is
skipped, indexing is idempotent per version.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.alerts import send_alert
from app.core.cache import clear_cache
from app.core.config import settings
from app.db.models import Document, IngestionJob, Source
from app.db.session import get_session_factory
from app.ingestion import discovery, robots
from app.ingestion.extractors.content import (
    ExtractedContent,
    extract_html,
    extract_markdown,
    extract_pdf,
)
from app.ingestion.fetcher import Fetcher
from app.ingestion.github import GitHubClient, release_to_page, repo_to_page
from app.ingestion.registry import DOCS_DOMAIN, category_for, docs_md_url
from app.ingestion.source_matching import source_for_url
from app.ingestion.url_utils import normalise_url
from app.ingestion.versioning import VersioningResult, upsert_document
from app.services.sarvam_client import SarvamClient, SarvamError

logger = logging.getLogger("sarvam_intelligence.pipeline")


class IngestionRunStats:
    def __init__(self) -> None:
        self.pages_processed = 0
        self.pages_changed = 0
        self.pages_failed = 0
        self.skipped_unchanged = 0
        self.errors: list[str] = []
        # Per-source outcome tracking: a failure on one page must not mark
        # every source as failed, and successful sources must still advance
        # their last_successful_sync_at.
        self.source_success: set[str] = set()
        self.source_failures: dict[str, list[str]] = {}

    def record_failure(self, source_id: str | None, message: str) -> None:
        if source_id:
            self.source_failures.setdefault(source_id, []).append(message)

    def to_metadata(self) -> dict:
        return {
            "pages_failed": self.pages_failed,
            "skipped_unchanged": self.skipped_unchanged,
            "errors": self.errors[:20],
        }


def _source_for_url(sources: list[Source], url: str) -> Source | None:
    """Find the owning source row for a URL (longest path prefix wins)."""
    return source_for_url(sources, url)


def _is_discovery_only(source: Source) -> bool:
    """Sources used only to discover URLs (llms.txt, GitHub repos API) never own
    documents, so they must not be judged by page-level sync timestamps."""
    url = source.url.lower()
    return url.endswith("/llms.txt") or (
        "api.github.com/orgs/" in url and url.endswith("/repos")
    )


def _interleave_known_pages(sources: list[Source], known_pages: list[str]) -> list[str]:
    """Round-robin known pages across sources, stalest source first.

    Sorting individual pages by timestamp lets one source with hundreds of
    pages fill the whole re-check reserve (microsecond timestamp differences
    decide the order). Interleaving one page per source guarantees every
    source gets checked in the same run.
    """
    from collections import defaultdict, deque

    by_source: dict[str, deque[str]] = defaultdict(deque)
    for url in known_pages:
        owner = _source_for_url(sources, url)
        by_source[owner.id if owner is not None else ""].append(url)

    def source_key(source_id: str) -> tuple[datetime, str]:
        owner = next((s for s in sources if s.id == source_id), None)
        last = owner.last_successful_sync_at if owner is not None else None
        if last is not None and last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        return (last or datetime.min.replace(tzinfo=timezone.utc), source_id)

    queues = [by_source[key] for key in sorted(by_source, key=source_key)]
    ordered: list[str] = []
    while any(queues):
        for queue in queues:
            if queue:
                ordered.append(queue.popleft())
    return ordered


async def _load_active_sources(db: AsyncSession) -> list[Source]:
    """Load active sources fresh; called again after a rollback expires ORM objects."""
    result = await db.execute(select(Source).where(Source.is_active.is_(True)))
    return list(result.scalars().all())


async def run_ingestion(
    db: AsyncSession,
    fetcher: Fetcher,
    github: GitHubClient,
    sarvam_client: SarvamClient | None = None,
    trigger: str = "manual",
) -> IngestionJob:
    """Execute one full ingestion pass. The caller owns the final commit."""
    job = IngestionJob(status="running", trigger=trigger)
    db.add(job)
    await db.flush()
    # Persist the running job immediately so the run is visible (and its
    # partial work durable via the per-25-page commits below).
    await db.commit()
    job_id = job.id

    stats = IngestionRunStats()
    started = time.monotonic()

    sources: list[Source] = await _load_active_sources(db)

    # GitHub pages: repositories (README is the repo page content) and releases.
    github_pages: list[dict] = []
    github_ok = True
    try:
        repos = await github.list_repos()
        for repo in repos[:25]:
            full_name = repo.get("full_name")
            readme = await github.get_readme(full_name) if full_name else None
            github_pages.append(repo_to_page(repo, readme=readme))
            if full_name:
                for release in await github.list_releases(full_name, limit=5):
                    github_pages.append(release_to_page(full_name, release))
    except Exception as exc:  # noqa: BLE001 - network failures must not kill the run
        github_ok = False
        logger.warning("GitHub discovery failed: %s", exc)
        stats.errors.append(f"github: {exc}")

    discovery_ok = True
    try:
        candidates = await discovery.discover_all(fetcher, github_pages=github_pages)
    except Exception as exc:  # noqa: BLE001 - discovery failure must not kill the run
        discovery_ok = False
        logger.warning("Discovery failed: %s", exc)
        stats.errors.append(f"discovery: {exc}")
        candidates = {}
    # Discovery-only sources (llms.txt, GitHub repos API) have no documents of
    # their own; mark them successful when the discovery step they power ran.
    for source in sources:
        if not _is_discovery_only(source):
            continue
        if "api.github.com" in source.url.lower() and not github_ok:
            continue
        if discovery_ok:
            stats.source_success.add(source.id)
    # GitHub payloads carry pre-fetched content; site/docs pages need fetching.
    pre_fetched = {p["url"]: p for p in github_pages}

    max_pages = settings.ingestion_max_pages_per_run
    indexed_docs = 0

    logger.info(
        "Discovery finished: %s candidate page(s) found; fetching up to %s this run",
        len(candidates) + len(pre_fetched), max_pages,
    )

    # Seed hubs (pricing, legal, home) are always checked directly.
    seed_urls = {s.url: s for s in sources if s.source_type == "website"}

    # New pages get priority over re-checks: the per-run cap then always
    # extends coverage instead of being spent re-validating already indexed
    # pages (repeated runs converge to full corpus coverage).
    known_result = await db.execute(select(Document.canonical_url))
    known_urls = {row[0] for row in known_result}
    candidate_urls = [u for u in candidates if u not in seed_urls]
    new_urls = [u for u in candidate_urls if u not in known_urls]
    known_pages = [u for u in candidate_urls if u in known_urls]
    # Rotate re-checks across sources: round-robin known pages with the stalest
    # source first, so the per-run cap never starves a source.
    known_pages = _interleave_known_pages(sources, known_pages)
    # Reserve part of the run for the stalest known pages before spending the
    # cap on new pages, so a steady stream of new pages cannot starve re-checks.
    known_reserve = known_pages[:50]
    known_rest = known_pages[50:]
    ordered_urls = [*seed_urls.keys(), *known_reserve, *new_urls, *known_rest]

    from app.ingestion.indexer import Indexer  # local import to avoid cycles

    indexer = Indexer(db, sarvam_client)

    for url in ordered_urls:
        if stats.pages_processed >= max_pages:
            logger.info("Ingestion cap reached (%s pages)", max_pages)
            break
        try:
            url = normalise_url(url)
        except Exception:  # noqa: BLE001
            continue
        category = candidates.get(url) or category_for(url)

        async def process_page(url: str = url, category: str = category) -> None:
            """Fetch, extract, version and index one page."""
            nonlocal indexed_docs
            if url in pre_fetched:
                page = pre_fetched[url]
                content = page.get("content") or ""
                if not content:
                    return
                extracted = ExtractedContent(
                    title=page.get("title") or url,
                    content=content,
                    content_type=page.get("content_kind", "markdown"),
                )
            else:
                md_url = docs_md_url(url)
                if md_url:
                    md_fetch = await fetcher.fetch_text(md_url, check_robots=True)
                    if md_fetch.ok and md_fetch.content.strip():
                        extracted = extract_markdown(url, md_fetch.content)
                        stats.pages_processed += 1
                        stored = await _store(
                            db, sources, url, url, extracted, category, stats, indexer
                        )
                        if stored:
                            indexed_docs += int(stored.needs_indexing)
                        return
                result_fetch = await fetcher.fetch_text(url, check_robots=True)
                if not result_fetch.ok:
                    stats.pages_failed += 1
                    if result_fetch.status not in (403, 404):
                        message = f"{url}: HTTP {result_fetch.status}"
                        stats.errors.append(message)
                        owner = _source_for_url(sources, url)
                        if owner is not None:
                            stats.record_failure(owner.id, message)
                    return
                if "pdf" in result_fetch.content_type:
                    extracted = extract_pdf(url, result_fetch.content.encode("utf-8", errors="replace"))
                elif "html" in result_fetch.content_type or "<html" in result_fetch.content[:2000].lower():
                    extracted = extract_html(url, result_fetch.content)
                else:
                    extracted = extract_markdown(url, result_fetch.content)

            stats.pages_processed += 1
            stored = await _store(db, sources, url, url, extracted, category, stats, indexer)
            if stored:
                indexed_docs += int(stored.needs_indexing)

        page_timeout = settings.ingestion_page_timeout_seconds
        try:
            async with asyncio.timeout(page_timeout):
                await process_page()
        except TimeoutError:
            # A hung network call, database query or extractor must never stall
            # the whole run: drop this page's partial work and continue.
            stats.pages_failed += 1
            message = f"{url}: timed out after {page_timeout:.0f}s"
            stats.errors.append(message)
            logger.warning("Page timed out after %.0fs, skipping: %s", page_timeout, url)
            # Roll back before touching ORM objects: a failed flush expires
            # them and any attribute access would raise PendingRollbackError.
            await db.rollback()
            sources = await _load_active_sources(db)
            job = await db.get(IngestionJob, job_id)
            owner = _source_for_url(sources, url)
            if owner is not None:
                stats.record_failure(owner.id, message)
        except Exception as exc:  # noqa: BLE001 - one page must never kill the run
            stats.pages_failed += 1
            message = f"{url}: {str(exc)[:300]}"
            stats.errors.append(message)
            logger.warning("Page failed (%s): %s", type(exc).__name__, url)
            await db.rollback()
            sources = await _load_active_sources(db)
            job = await db.get(IngestionJob, job_id)
            owner = _source_for_url(sources, url)
            if owner is not None:
                stats.record_failure(owner.id, message)

        if stats.pages_processed % 25 == 0:
            # Commit progress so a stop or crash never loses the whole run.
            await db.commit()
            logger.info(
                "Progress: %s/%s page(s) processed, %s changed, %s failed",
                stats.pages_processed, max_pages, stats.pages_changed, stats.pages_failed,
            )

    job.pages_processed = stats.pages_processed
    job.pages_changed = stats.pages_changed
    job.completed_at = datetime.now(timezone.utc)
    job.metadata_json = stats.to_metadata()
    job.status = "completed_with_errors" if stats.errors else "completed"

    now = datetime.now(timezone.utc)
    for source in sources:
        source.last_checked_at = now
        failures = stats.source_failures.get(source.id, [])
        if failures:
            source.last_failure_at = now
            source.last_failure_reason = failures[0][:1024]
        if source.id in stats.source_success:
            source.last_successful_sync_at = now
            if not failures:
                # A successful sync clears the old failure so a source that
                # failed once and later recovered is not reported as failed.
                source.last_failure_at = None
                source.last_failure_reason = None

    if stats.errors or job.status != "completed":
        await send_alert(
            {
                "event": "ingestion_run",
                "job_id": job.id,
                "status": job.status,
                "trigger": trigger,
                "pages_processed": stats.pages_processed,
                "pages_changed": stats.pages_changed,
                "pages_failed": stats.pages_failed,
                "errors": stats.errors[:20],
                "completed_at": job.completed_at.isoformat() if job.completed_at else None,
            }
        )

    clear_cache()

    logger.info(
        "Ingestion run finished in %.1fs: %s processed, %s changed, %s failed",
        time.monotonic() - started, stats.pages_processed, stats.pages_changed, stats.pages_failed,
    )
    return job


async def _store(
    db: AsyncSession,
    sources: list[Source],
    canonical_url: str,
    original_url: str,
    extracted: ExtractedContent,
    category: str,
    stats: IngestionRunStats,
    indexer,
) -> VersioningResult | None:
    """Find the owning source row, version the content, index when changed."""
    source = _source_for_url(sources, canonical_url)
    if source is None:
        return None
    if not extracted.content.strip():
        stats.skipped_unchanged += 1
        return None

    try:
        result = await upsert_document(
            db,
            source,
            canonical_url=canonical_url,
            original_url=original_url,
            title=extracted.title,
            category=category,
            language=extracted.language,
            content=extracted.content,
            publication_date=extracted.publication_date,
        )
    except Exception as exc:  # noqa: BLE001
        # Let the caller roll back the failed flush, reload the expired ORM
        # objects and record the failure against the owning source.
        logger.warning("Versioning failed for %s: %s", canonical_url, str(exc)[:300])
        raise

    stats.source_success.add(source.id)
    if result.needs_indexing:
        stats.pages_changed += 1
        try:
            await indexer.index_version(result.document.id, result.version, extracted.title)
        except SarvamError as exc:
            logger.warning("Indexing failed for %s (%s)", canonical_url, exc.code)
            message = f"{canonical_url}: indexing {exc.code}"
            stats.errors.append(message)
            stats.record_failure(source.id, message)
    else:
        stats.skipped_unchanged += 1
    return result


async def run_once(trigger: str = "manual") -> dict:
    """Standalone entry point: seed registry and run one ingestion pass."""
    from app.ingestion.registry import seed_registry

    factory = get_session_factory()
    async with factory() as db:
        await seed_registry()
        fetcher = Fetcher()
        github = GitHubClient()
        job = await run_ingestion(db, fetcher, github, trigger=trigger)
        await db.commit()
        return {
            "job_id": job.id,
            "status": job.status,
            "pages_processed": job.pages_processed,
            "pages_changed": job.pages_changed,
        }


async def ingestion_summary(db: AsyncSession) -> dict:
    """Status snapshot for /api/admin/sync/status and health."""
    jobs_result = await db.execute(
        select(IngestionJob).order_by(IngestionJob.started_at.desc()).limit(10)
    )
    jobs = jobs_result.scalars().all()
    sources_result = await db.execute(select(Source).order_by(Source.url))
    sources = sources_result.scalars().all()
    doc_count = (await db.execute(select(func.count()).select_from(Document))).scalar() or 0
    from app.services.freshness import last_successful_sync_at

    last_success = await last_successful_sync_at(db)
    return {
        "last_successful_sync_at": last_success,
        "document_count": doc_count,
        "recent_jobs": [
            {
                "id": j.id,
                "status": j.status,
                "trigger": j.trigger,
                "started_at": j.started_at,
                "completed_at": j.completed_at,
                "pages_processed": j.pages_processed,
                "pages_changed": j.pages_changed,
                "error_message": j.error_message,
                "metadata": j.metadata_json,
            }
            for j in jobs
        ],
        "sources": [
            {
                "id": s.id,
                "url": s.url,
                "title": s.title,
                "last_checked_at": s.last_checked_at,
                "last_successful_sync_at": s.last_successful_sync_at,
                "last_failure_at": s.last_failure_at,
                "last_failure_reason": s.last_failure_reason,
            }
            for s in sources
        ],
    }
