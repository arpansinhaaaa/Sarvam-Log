"""Source registry seeds.

The registry lives in the database; these are the PRD §5 seed definitions
inserted once (and re-applied idempotently by `python -m app.ingestion.seed_registry`).

Seed coverage (PRD §5.1/§5.2/§5.3 + the owner's requirement that all published
Sarvam blogs are indexed):
- Official website + blog hub + pricing + legal pages.
- API documentation root, API hub, API reference hub and the machine-readable
  docs index (llms.txt).
- Documentation changelog (dated entries; approved "What's New" source).
- The public GitHub organisation (repos + releases via the REST API).

Discovery (sitemaps, llms.txt indexes, GitHub API) expands these into individual
document pages at run time; the registry itself stays small and configurable.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.db.session import get_session_factory
from app.db.models import Source
from sqlalchemy import select


@dataclass(frozen=True)
class SeedSource:
    url: str
    domain: str
    title: str
    category: str  # blog | documentation | api_reference | pricing | legal | github | changelog | website
    source_type: str  # website | docs_page | github_org | index
    reliability: str  # official | approved | third_party
    check_interval_hours: int

    @property
    def kwargs(self) -> dict:
        return dict(
            url=self.url,
            domain=self.domain,
            title=self.title,
            category=self.category,
            source_type=self.source_type,
            reliability=self.reliability,
            check_interval_hours=self.check_interval_hours,
            is_active=True,
        )


SEED_SOURCES: list[SeedSource] = [
    # Official website (PRD §5.1)
    SeedSource("https://www.sarvam.ai/", "www.sarvam.ai", "Sarvam AI — Home", "website", "website", "official", 12),
    SeedSource("https://www.sarvam.ai/blogs", "www.sarvam.ai", "Sarvam AI Blog", "blog", "index", "official", 6),
    SeedSource("https://www.sarvam.ai/api-pricing", "www.sarvam.ai", "Sarvam API Pricing", "pricing", "website", "official", 12),
    SeedSource("https://www.sarvam.ai/terms-of-service", "www.sarvam.ai", "Sarvam Terms of Service", "legal", "website", "official", 12),
    SeedSource("https://www.sarvam.ai/privacy-policy", "www.sarvam.ai", "Sarvam Privacy Policy", "legal", "website", "official", 12),
    # Official API documentation (PRD §5.2)
    SeedSource("https://docs.sarvam.ai/", "docs.sarvam.ai", "Sarvam AI Developer Documentation", "documentation", "index", "official", 6),
    SeedSource("https://docs.sarvam.ai/api/", "docs.sarvam.ai", "Sarvam Model API Guides", "documentation", "index", "official", 6),
    SeedSource("https://docs.sarvam.ai/api-reference/", "docs.sarvam.ai", "Sarvam API Reference", "api_reference", "index", "official", 6),
    SeedSource("https://docs.sarvam.ai/llms.txt", "docs.sarvam.ai", "Sarvam Docs Machine Index (llms.txt)", "documentation", "index", "official", 6),
    SeedSource("https://docs.sarvam.ai/changelog/", "docs.sarvam.ai", "Sarvam Changelog", "changelog", "index", "official", 6),
    # Public GitHub organisation (PRD §5.3)
    SeedSource("https://github.com/sarvamai", "github.com", "Sarvam AI GitHub Organisation", "github", "github_org", "official", 6),
    SeedSource("https://api.github.com/orgs/sarvamai/repos", "api.github.com", "Sarvam GitHub Repositories", "github", "index", "official", 6),
]

# URL patterns that classify discovered documents into browse categories.
CATEGORY_PATTERNS: list[tuple[str, str]] = [
    ("/blogs/", "blog"),
    ("/api-reference/", "api_reference"),
    ("/api/token-factory/models/", "model_doc"),
    ("/api/api-guides-tutorials/models/", "model_doc"),
    ("/api/api-guides-tutorials/", "documentation"),
    ("/api/", "documentation"),
    ("/changelog/", "changelog"),
    ("api-pricing", "pricing"),
    ("terms-of-service", "legal"),
    ("privacy-policy", "legal"),
]

# docs.sarvam.ai pages publish clean Markdown at `{url}.md` (advertised in llms.txt).
DOCS_MD_SUFFIX = ".md"
DOCS_DOMAIN = "docs.sarvam.ai"


def category_for(url: str) -> str:
    for pattern, category in CATEGORY_PATTERNS:
        if pattern in url:
            return category
    return "website"


def docs_md_url(url: str) -> str | None:
    """Markdown form of a docs.sarvam.ai page, when it has one.

    The documentation advertises clean Markdown at `{url}.md` (llms.txt). Section
    hubs (empty or "/" paths) and the machine index have no .md form.
    """
    from urllib.parse import urlparse

    if DOCS_DOMAIN not in url or url.rstrip("/").endswith(DOCS_MD_SUFFIX):
        return None
    if "llms.txt" in url:
        return None
    parsed = urlparse(url)
    if not parsed.path or parsed.path == "/":
        return None
    return url.rstrip("/") + DOCS_MD_SUFFIX


async def seed_registry() -> int:
    """Insert any missing seed sources; returns the number added."""
    factory = get_session_factory()
    added = 0
    async with factory() as session:
        for seed in SEED_SOURCES:
            result = await session.execute(select(Source).where(Source.url == seed.url))
            existing = result.scalar_one_or_none()
            if existing is None:
                session.add(Source(**seed.kwargs))
                added += 1
            else:
                existing.title = seed.title
                existing.category = seed.category
                existing.source_type = seed.source_type
                existing.check_interval_hours = seed.check_interval_hours
        await session.commit()
    return added
