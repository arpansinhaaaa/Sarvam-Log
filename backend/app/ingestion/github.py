"""GitHub ingestion via the public REST API.

Only public repositories, releases and READMEs of the approved Sarvam AI
organisation are collected (PRD §5.3). An optional GITHUB_TOKEN raises the
unauthenticated 60 req/h limit. README content is retrieved through the
contents API (base64 JSON) on api.github.com, an allowlisted domain.
"""

from __future__ import annotations

import base64
import logging
import re

import httpx

from app.core.config import settings

logger = logging.getLogger("sarvam_intelligence.github")

ORG = "sarvamai"
_BASE = "https://api.github.com"


class GitHubClient:
    def __init__(self, token: str | None = None, timeout: float | None = None) -> None:
        self._token = token if token is not None else settings.github_token
        self._timeout = timeout if timeout is not None else 30.0

    def _headers(self) -> dict[str, str]:
        headers = {"Accept": "application/vnd.github+json", "User-Agent": "SarvamLogBot/0.1"}
        if self._token:
            headers["Authorization"] = f"Bearer {self._token}"
        return headers

    async def list_repos(self, client: httpx.AsyncClient | None = None) -> list[dict]:
        own = client is None
        client = client or httpx.AsyncClient(timeout=self._timeout)
        try:
            repos: list[dict] = []
            page = 1
            while True:
                response = await client.get(
                    f"{_BASE}/orgs/{ORG}/repos",
                    params={"per_page": 100, "page": page, "sort": "updated"},
                    headers=self._headers(),
                )
                if response.status_code != 200:
                    logger.warning("GitHub repos listing failed: %s", response.status_code)
                    return repos
                batch = response.json()
                if not batch:
                    break
                repos.extend(batch)
                page += 1
                if page > 10:  # bounded: 1000 repos is far beyond the org's size
                    break
            return [r for r in repos if not r.get("archived")]
        finally:
            if own:
                await client.aclose()

    async def list_releases(self, repo_full_name: str, limit: int = 10) -> list[dict]:
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.get(
                f"{_BASE}/repos/{repo_full_name}/releases",
                params={"per_page": limit},
                headers=self._headers(),
            )
            if response.status_code != 200:
                return []
            return response.json()

    async def get_readme(self, repo_full_name: str, max_chars: int = 100_000) -> str | None:
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.get(
                f"{_BASE}/repos/{repo_full_name}/readme", headers=self._headers()
            )
            if response.status_code != 200:
                return None
            data = response.json()
            encoded = data.get("content")
            if not encoded:
                return None
            try:
                text = base64.b64decode(encoded).decode("utf-8", errors="replace")
            except Exception:  # noqa: BLE001
                return None
            return text[:max_chars]


def repo_to_page(repo: dict, readme: str | None = None) -> dict:
    """A GitHub repository as an ingestable page.

    The repository page renders its README, so the README text IS the page
    content and the README's own H1 is the document title.
    """
    parts: list[str] = []
    if repo.get("description"):
        parts.append(str(repo["description"]))
    title = repo.get("name") or "Sarvam repository"
    if readme and readme.strip():
        text = readme.strip()
        parts.append(text)
        heading = re.search(r"^#\s+(.+?)\s*$", text, re.MULTILINE)
        if heading:
            title = heading.group(1).strip()
    return {
        "url": repo.get("html_url") or f"https://github.com/{repo.get('full_name', ORG)}",
        "title": title,
        "category": "github",
        "content_kind": "github_repo",
        "content": "\n\n".join(parts),
        "payload": repo,
    }


def release_to_page(repo_full_name: str, release: dict) -> dict:
    tag = release.get("tag_name") or "release"
    name = release.get("name") or tag
    published = release.get("published_at") or ""
    body = release.get("body") or ""
    return {
        "url": release.get("html_url")
        or f"https://github.com/{repo_full_name}/releases/tag/{tag}",
        "title": f"{repo_full_name} — {name}",
        "category": "github_release",
        "content_kind": "github_release",
        "content": f"# {repo_full_name} release {tag} — {name}\n\nPublished: {published}\n\n{body}",
        "publication_date": published or None,
    }
