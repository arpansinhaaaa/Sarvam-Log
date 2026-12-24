"""Unit tests: URL normalisation, allowlist enforcement and SSRF guards."""

from __future__ import annotations

import socket

import pytest

from app.ingestion import url_utils
from app.ingestion.url_utils import UnsafeUrlError, canonical_document_key, normalise_url, validate_public_url


@pytest.fixture
def dns(monkeypatch):
    """Deterministic DNS: allowlisted hosts resolve publicly; everything else
    resolves to a loopback address (so it must be rejected)."""
    def fake_getaddrinfo(host, *args, **kwargs):
        if host in url_utils.ALLOWED_DOMAINS:
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]

    monkeypatch.setattr(url_utils.socket, "getaddrinfo", fake_getaddrinfo)


class TestNormaliseUrl:
    def test_strips_fragment_and_tracking(self):
        url = "https://www.sarvam.ai/blogs/sarvam-m?utm_source=x&ref=twitter#top"
        assert normalise_url(url) == "https://www.sarvam.ai/blogs/sarvam-m"

    def test_lowercases_scheme_and_host(self):
        assert normalise_url("HTTPS://WWW.Sarvam.AI/Blogs") == "https://www.sarvam.ai/Blogs"

    def test_keeps_semantic_query_params(self):
        url = "https://docs.sarvam.ai/api?section=models"
        assert normalise_url(url) == url

    def test_rejects_url_without_scheme(self):
        with pytest.raises(UnsafeUrlError):
            normalise_url("www.sarvam.ai/blogs")

    def test_resolves_relative_against_base(self):
        assert normalise_url("/blogs/x", "https://www.sarvam.ai") == "https://www.sarvam.ai/blogs/x"

    def test_document_key_is_stable(self):
        assert canonical_document_key("https://www.sarvam.ai/a#frag") == canonical_document_key(
            "https://www.sarvam.ai/a"
        )


class TestValidatePublicUrl:
    def test_accepts_approved_https(self, dns):
        assert validate_public_url("https://docs.sarvam.ai/api") == "https://docs.sarvam.ai/api"

    def test_rejects_http(self, dns):
        with pytest.raises(UnsafeUrlError):
            validate_public_url("http://docs.sarvam.ai/api")

    def test_rejects_unapproved_domain(self, dns):
        with pytest.raises(UnsafeUrlError):
            validate_public_url("https://evil.example.com/docs")

    def test_rejects_private_ip_redirect_target(self, dns):
        with pytest.raises(UnsafeUrlError):
            validate_public_url("https://169.254.169.254/latest/meta-data")

    def test_rejects_non_allowlisted_private_host(self, dns):
        with pytest.raises(UnsafeUrlError):
            validate_public_url("https://internal.mycorp.local/x")

    def test_rejects_allowlisted_host_resolving_to_loopback(self, monkeypatch):
        monkeypatch.setattr(
            url_utils.socket,
            "getaddrinfo",
            lambda host, *a, **k: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))],
        )
        with pytest.raises(UnsafeUrlError):
            validate_public_url("https://www.sarvam.ai/")  # DNS-poisoned allowlisted host

    def test_rejects_url_without_host(self, dns):
        with pytest.raises(UnsafeUrlError):
            validate_public_url("https://")
