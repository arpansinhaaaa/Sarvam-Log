"""Embedding service: the official EmbeddingGemma 2 prefixes, batching, validation.

Document prefix:  title: {document_title} | text: {document_content}
Query prefix:     task: search result | query: {user_question}

Verified behaviour: the API does NOT add prefixes itself; retrieval quality drops
without them. Vectors are 768-dimensional and unit-length.
"""

from __future__ import annotations

import logging
from collections import OrderedDict

from app.core.config import settings
from app.services.sarvam_client import SarvamClient, SarvamError

logger = logging.getLogger("sarvam_intelligence.embeddings")

DOCUMENT_PREFIX = "title: {title} | text: {content}"
QUERY_PREFIX = "task: search result | query: {text}"

# Query embeddings are deterministic per (model, prefixed input), so re-asks
# (session history, repeated questions) reuse the vector instead of paying the
# provider round trip. Bounded LRU; only successful results are cached.
_QUERY_CACHE_LIMIT = 256
_query_cache: OrderedDict[tuple[str, str], list[float]] = OrderedDict()


def clear_query_cache() -> None:
    """Drop cached query embeddings (tests, model changes)."""
    _query_cache.clear()


def document_input(title: str, content: str) -> str:
    return DOCUMENT_PREFIX.format(title=title or "none", content=content)


def query_input(question: str) -> str:
    return QUERY_PREFIX.format(text=question)


class EmbeddingService:
    def __init__(self, client: SarvamClient | None = None, batch_size: int | None = None) -> None:
        self._client = client
        self._batch_size = batch_size or 32

    @property
    def client(self) -> SarvamClient:
        if self._client is None:
            self._client = SarvamClient()
        return self._client

    async def embed_documents(self, title: str, contents: list[str]) -> list[list[float]]:
        """Embed document chunks in batches; preserves input order."""
        vectors: list[list[float]] = []
        for start in range(0, len(contents), self._batch_size):
            batch = [document_input(title, c) for c in contents[start : start + self._batch_size]]
            vectors.extend(await self.client.embed(batch))
        return vectors

    async def embed_queries(self, questions: list[str]) -> list[list[float]]:
        return await self.client.embed([query_input(q) for q in questions])

    async def embed_query(self, question: str) -> list[float]:
        """One query embedding, cached per (model, prefixed input).

        A repeated question skips the provider call entirely; failures are
        never cached.
        """
        key = (settings.sarvam_embedding_model, query_input(question))
        cached = _query_cache.get(key)
        if cached is not None:
            _query_cache.move_to_end(key)
            return cached

        result = await self.embed_queries([question])
        vector = result[0]
        _query_cache[key] = vector
        if len(_query_cache) > _QUERY_CACHE_LIMIT:
            _query_cache.popitem(last=False)
        return vector
