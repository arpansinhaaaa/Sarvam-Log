"""URL normalisation and safety checks.

Rules (PRD §9.6, Architecture §11.3):
- Only https (and http followed by an https redirect hop policy: fetcher validates).
- Only approved domains; nothing outside the allowlist is ever fetched.
- Private, loopback, link-local and metadata destinations are rejected (SSRF guard).
- Redirect destinations are re-validated before following.
"""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urldefrag, urljoin, urlparse, urlunparse

from app.core.config import settings

# Approved public source domains (PRD §5). Adding a domain is a registry decision,
# never a code convenience.
ALLOWED_DOMAINS: frozenset[str] = frozenset(
    {
        "www.sarvam.ai",
        "sarvam.ai",
        "docs.sarvam.ai",
        "github.com",
        "api.github.com",
        "raw.githubusercontent.com",
    }
)

_PRIVATE_NETWORKS = [
    ipaddress.ip_network(net)
    for net in (
        "0.0.0.0/8",
        "10.0.0.0/8",
        "100.64.0.0/10",
        "127.0.0.0/8",
        "169.254.0.0/16",
        "172.16.0.0/12",
        "192.0.0.0/29",
        "192.168.0.0/16",
        "198.18.0.0/15",
        "224.0.0.0/4",
        "240.0.0.0/4",
        "::1/128",
        "fc00::/7",
        "fe80::/10",
    )
]


class UnsafeUrlError(ValueError):
    pass


def normalise_url(url: str, base_url: str | None = None) -> str:
    """Canonical form: lowercase scheme/host, no fragment, no tracking params."""
    if base_url and not urlparse(url).scheme:
        url = urljoin(base_url, url)
    parsed = urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        raise UnsafeUrlError(f"Invalid URL: {url!r}")
    scheme = parsed.scheme.lower()
    host = parsed.netloc.lower()
    path = parsed.path or "/"
    # Strip common tracking parameters; keep everything semantically meaningful.
    kept = []
    for part in (parsed.query or "").split("&"):
        if not part:
            continue
        key = part.split("=", 1)[0].lower()
        if key in {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "fbclid"}:
            continue
        kept.append(part)
    query = "&".join(kept)
    return urlunparse((scheme, host, path, "", query, ""))


def domain_of(url: str) -> str:
    return urlparse(url).netloc.lower()


def validate_public_url(url: str) -> str:
    """Raise UnsafeUrlError unless the URL is https/allowlisted/not private-network."""
    parsed = urlparse(url)
    if parsed.scheme != "https":
        raise UnsafeUrlError(f"Only https URLs are allowed: {url!r}")
    host = (parsed.hostname or "").lower()
    if not host:
        raise UnsafeUrlError(f"URL has no host: {url!r}")
    if host not in ALLOWED_DOMAINS:
        raise UnsafeUrlError(f"Domain not in the approved allowlist: {host!r}")
    if not is_safe_host(host):
        raise UnsafeUrlError(f"Host resolves to a private or reserved network: {host!r}")
    return url


def is_safe_host(host: str) -> bool:
    """True when the host is a public allowlisted domain that does not resolve to
    a private/loopback/link-local address. Pure hostnames in the allowlist are
    always DNS names, never raw IPs."""
    if not host:
        return False
    try:
        ipaddress.ip_address(host)
        return False  # Raw IP addresses are never fetched.
    except ValueError:
        pass
    if host not in ALLOWED_DOMAINS:
        return False
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    for info in infos:
        address = info[4][0]
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            continue
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return False
        if any(ip in network for network in _PRIVATE_NETWORKS):
            return False
    return True


def canonical_document_key(url: str) -> str:
    """Stable key for document identity: normalised, defragmented URL."""
    return urldefrag(normalise_url(url))[0]


def same_domain(url: str, domain: str) -> bool:
    return domain_of(url) == domain.lower()


def user_agent() -> str:
    return settings.crawler_user_agent
