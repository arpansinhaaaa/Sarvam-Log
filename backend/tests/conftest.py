"""Shared test fixtures: isolated SQLite database per test, app overrides."""

from __future__ import annotations

import asyncio
from typing import AsyncIterator

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from httpx import AsyncClient, MockTransport, Response

from app.core.config import settings
from app.db.base import Base
from app.db.session import create_engine, dispose_engine


@pytest.fixture(autouse=True)
def _sandbox_dns(monkeypatch):
    """The dev sandbox blocks DNS. Resolve allowlisted hosts to a public IP so
    URL validation is deterministic; everything else resolves to loopback
    (and must therefore be rejected as unsafe)."""
    import socket as socket_module

    from app.ingestion import url_utils

    def fake_getaddrinfo(host, *args, **kwargs):
        if host in url_utils.ALLOWED_DOMAINS:
            return [(socket_module.AF_INET, socket_module.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]
        return [(socket_module.AF_INET, socket_module.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]

    monkeypatch.setattr(url_utils.socket, "getaddrinfo", fake_getaddrinfo)


@pytest.fixture(autouse=True)
def _reset_settings():
    """Keep tests independent: nothing depends on a previous test's settings."""
    settings.admin_api_token = ""
    settings.chat_rate_limit_per_minute = 10
    settings.feedback_rate_limit_per_minute = 5
    settings.transcribe_rate_limit_per_minute = 10
    settings.tts_rate_limit_per_minute = 10
    settings.transcribe_max_bytes = 4 * 1024 * 1024
    settings.chat_timeout_seconds = 240.0
    settings.sarvam_max_retries = 2
    settings.redis_url = ""
    settings.alert_webhook_url = ""
    yield
    settings.admin_api_token = ""
    settings.chat_rate_limit_per_minute = 10
    settings.feedback_rate_limit_per_minute = 5
    settings.transcribe_rate_limit_per_minute = 10
    settings.tts_rate_limit_per_minute = 10
    settings.transcribe_max_bytes = 4 * 1024 * 1024
    settings.chat_timeout_seconds = 240.0
    settings.sarvam_max_retries = 2
    settings.redis_url = ""
    settings.alert_webhook_url = ""


@pytest.fixture(autouse=True)
def _clear_query_embedding_cache():
    """Query-embedding cache must never leak between tests."""
    from app.services.embeddings import clear_query_cache

    clear_query_cache()
    yield
    clear_query_cache()


@pytest.fixture(autouse=True)
def _clear_caches():
    """Browse cache and rate-limit buckets must never leak between tests."""
    from app.core.cache import clear_cache
    from app.core.rate_limit import clear_rate_limits

    clear_cache()
    clear_rate_limits()
    yield
    clear_cache()
    clear_rate_limits()


@pytest_asyncio.fixture
async def db_engine(tmp_path):
    url = f"sqlite+aiosqlite:///{tmp_path}/test.db"
    settings.database_url = url
    await dispose_engine()
    engine = create_engine(url)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()
    await dispose_engine()


@pytest_asyncio.fixture
async def db_session(db_engine) -> AsyncIterator[AsyncSession]:
    factory = async_sessionmaker(db_engine, expire_on_commit=False, autoflush=False)
    async with factory() as session:
        yield session


def make_embedding(value: float = 0.1, dimensions: int | None = None) -> list[float]:
    """Deterministic unit-length test vector."""
    dims = dimensions or settings.embedding_dimensions
    norm = (dims * value * value) ** 0.5
    return [value / norm] * dims


def orthogonal_embedding(dimensions: int | None = None) -> list[float]:
    """Unit vector orthogonal to every make_embedding() constant vector."""
    dims = dimensions or settings.embedding_dimensions
    values = [1.0 if i % 2 == 0 else -1.0 for i in range(dims)]
    norm = sum(v * v for v in values) ** 0.5
    return [v / norm for v in values]


def embedding_response(vectors: list[list[float]], model: str = "embeddinggemma-2") -> Response:
    return Response(
        200,
        json={
            "object": "list",
            "model": model,
            "data": [
                {"object": "embedding", "index": i, "embedding": v} for i, v in enumerate(vectors)
            ],
            "usage": {"prompt_tokens": 1, "total_tokens": 1},
        },
    )


def chat_response(content: str, model: str = "sarvam-105b") -> Response:
    return Response(
        200,
        json={
            "id": "chatcmpl-test",
            "model": model,
            "choices": [
                {"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": content}}
            ],
        },
    )


def translate_response(text: str) -> Response:
    return Response(200, json={"translated_text": text})


def transcribe_response(transcript: str, language_code: str = "en-IN") -> Response:
    return Response(
        200,
        json={"request_id": "test", "transcript": transcript, "language_code": language_code},
    )


def make_wav_bytes(frames: bytes = b"\x00\x00" * 100, sample_rate: int = 22050) -> bytes:
    import io
    import wave

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(frames)
    return buffer.getvalue()


def tts_response(audio: bytes | None = None) -> Response:
    import base64

    payload = audio if audio is not None else make_wav_bytes()
    return Response(
        200,
        json={"request_id": "test", "audios": [base64.b64encode(payload).decode("ascii")]},
    )


@pytest.fixture
def sarvam_transport():
    """A MockTransport scripted by each test through the `script` dict."""
    from app.services.sarvam_client import SarvamClient

    def build(handler) -> SarvamClient:
        return SarvamClient(
            api_key="test-key",
            transport=MockTransport(handler),
        )

    return build
