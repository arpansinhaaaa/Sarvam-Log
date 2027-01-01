"""Source ownership matching.

Several registered sources share a domain (`www.sarvam.ai`, `docs.sarvam.ai`),
so a domain-only match attributes every page on that domain to whichever source
row happens to come first. Ownership is decided by the longest URL path prefix
instead: `/blogs/...` belongs to the blog source, `/api-reference/...` to the
API reference source, `/changelog/...` to the changelog source, and the root
source only owns the pages no more specific prefix claims.
"""

from __future__ import annotations

from urllib.parse import urlparse

from app.db.models import Source


def _normalise_path(path: str) -> str:
    path = path or "/"
    if not path.startswith("/"):
        path = "/" + path
    if len(path) > 1:
        path = path.rstrip("/")
    return path


def source_prefix(source_url: str) -> tuple[str, str]:
    """Return (domain, normalised path prefix) for a registered source URL."""
    parsed = urlparse(source_url)
    return parsed.netloc.lower(), _normalise_path(parsed.path)


def _path_matches(path: str, prefix: str) -> bool:
    if prefix == "/":
        return True
    return path == prefix or path.startswith(prefix + "/")


def source_for_url(sources: list[Source], url: str) -> Source | None:
    """Find the owning source row for a URL by longest matching path prefix."""
    parsed = urlparse(url)
    domain = parsed.netloc.lower()
    path = _normalise_path(parsed.path)

    best: Source | None = None
    best_length = -1
    for source in sources:
        source_domain, prefix = source_prefix(source.url)
        if source_domain != domain:
            continue
        if not _path_matches(path, prefix):
            continue
        if len(prefix) > best_length:
            best = source
            best_length = len(prefix)
    if best is not None:
        return best

    # Same-organisation fallback for subdomains discovery reaches but the
    # registry does not name directly (for example api.github.com).
    for source in sources:
        source_domain, _prefix = source_prefix(source.url)
        if domain == source_domain or domain.endswith("." + source_domain):
            return source
    for source in sources:
        if domain.endswith("sarvam.ai"):
            return source
    return None
