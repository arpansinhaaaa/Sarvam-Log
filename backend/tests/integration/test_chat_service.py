"""Integration test: the full chat RAG flow with a mocked Sarvam provider.

Covers: hybrid retrieval with citations, selective translation, abstention on
insufficient evidence, provider-not-configured, per-language response
metadata, the query-embedding cache, and translation/embedding running
concurrently — the PRD's core acceptance behaviours.
"""

from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timezone

import httpx
import pytest
from sqlalchemy import select

from app.db.models import Document, DocumentVersion, Source
from app.schemas.chat import ChatRequest
from app.services.chat_service import ChatService
from app.services.sarvam_client import SarvamClient, SarvamError
from tests.conftest import chat_response, make_embedding, orthogonal_embedding, translate_response

DOC_CONTENT = """# Sarvam-105B Model Page\n\nFlagship 105B-parameter chat model with a 128K context window.\n\n## Pricing\n\nInput Rs 10 per 1M tokens, output Rs 25 per 1M tokens (introductory).\n\n## Limits\n\nmax_tokens defaults to 2048 on the legacy endpoint.\n"""


@pytest.fixture
async def indexed_doc(db_session):
    """One indexed document with two chunks and embeddings."""
    source = Source(
        url="https://docs.sarvam.ai/",
        domain="docs.sarvam.ai",
        title="Sarvam Docs",
        category="documentation",
        source_type="index",
        reliability="official",
    )
    db_session.add(source)
    await db_session.flush()
    document = Document(
        source_id=source.id,
        canonical_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        original_url="https://docs.sarvam.ai/api/token-factory/models/sarvam-105b",
        title="Sarvam-105B",
        category="model_doc",
        language="en-IN",
    )
    db_session.add(document)
    await db_session.flush()
    version = DocumentVersion(
        document_id=document.id,
        version_number=1,
        content=DOC_CONTENT,
        content_hash="hash-1",
        publication_date=datetime(2026, 12, 1, tzinfo=timezone.utc),
        indexed_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )
    db_session.add(version)
    await db_session.flush()
    document.current_version_id = version.id
    await db_session.flush()
    await db_session.commit()
    return document, version


def _script_sarvam(
    answer: str = "The Sarvam 105B context window is 128K tokens [E1].",
    translated: str | None = None,
    embedding_seed: float = 0.4,
):
    """MockTransport that returns embeddings for anything and a fixed answer."""
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/v2/embeddings":
            body = json.loads(request.content)
            n = len(body["input"])
            return httpx.Response(
                200,
                json={
                    "object": "list",
                    "model": "embeddinggemma-2",
                    "data": [
                        {"object": "embedding", "index": i, "embedding": make_embedding(embedding_seed)}
                        for i in range(n)
                    ],
                },
            )
        if path == "/translate":
            return translate_response(translated or "What is the Sarvam 105B context window?")
        if path == "/v2/chat/completions":
            return chat_response(answer)
        return httpx.Response(404, json={"error": {"code": "not_found_error"}})

    return handler


async def _seed_chunks(db_session, version, vectors: list[list[float]] | None = None):
    """Store chunks for the indexed document with the given embeddings."""
    from app.db.models import DocumentChunk

    contents = [
        "Flagship 105B-parameter chat model with a 128K context window.",
        "Input Rs 10 per 1M tokens, output Rs 25 per 1M tokens (introductory).",
    ]
    vectors = vectors or [make_embedding(0.4), make_embedding(0.4)]
    for i, (content, vector) in enumerate(zip(contents, vectors)):
        db_session.add(
            DocumentChunk(
                document_id=version.document_id,
                version_id=version.id,
                chunk_index=i,
                heading_path="Overview",
                content=content,
                embedding=vector,
                token_count=20,
            )
        )
    await db_session.commit()


async def test_related_documents_requires_title_or_two_body_terms_and_skips_generic(db_session):
    from app.db.repositories import chunks as chunk_repo

    source = Source(
        url="https://docs.sarvam.ai/",
        domain="docs.sarvam.ai",
        title="Sarvam Docs",
        category="documentation",
        source_type="index",
        reliability="official",
    )
    db_session.add(source)
    await db_session.flush()

    async def add_doc(title: str, category: str, content: str, slug: str) -> Document:
        document = Document(
            source_id=source.id,
            canonical_url=f"https://docs.sarvam.ai/{slug}",
            original_url=f"https://docs.sarvam.ai/{slug}",
            title=title,
            category=category,
            language="en-IN",
        )
        db_session.add(document)
        await db_session.flush()
        version = DocumentVersion(
            document_id=document.id,
            version_number=1,
            content=content,
            content_hash=f"hash-{slug}",
            indexed_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
        )
        db_session.add(version)
        await db_session.flush()
        document.current_version_id = version.id
        await db_session.flush()
        return document

    evidence = await add_doc(
        "Sarvam-105B", "model_doc", "Sarvam-105B context window is 128K.", "models/sarvam-105b"
    )
    title_match = await add_doc(
        "Sarvam-105B pricing", "pricing", "Rates for the model.", "pricing/sarvam-105b"
    )
    two_body_terms = await add_doc(
        "Model comparison notes",
        "documentation",
        "Sarvam-105B and context limits compared.",
        "notes/compare",
    )
    one_body_term = await add_doc(
        "Release notes", "changelog", "Mentions sarvam-105b once.", "changelog/1"
    )
    generic_title = await add_doc(
        "Overview", "documentation", "Sarvam-105B context window overview.", "overview"
    )
    legal_page = await add_doc(
        "Terms of Service", "legal", "Sarvam-105B context window terms.", "terms"
    )
    github_page = await add_doc(
        "Sarvam-105B examples", "github", "Sarvam-105B context window examples.", "github/examples"
    )
    await db_session.commit()

    related = await chunk_repo.related_documents(
        db_session, [evidence.id], query="Sarvam-105B context window"
    )
    ids = [item["id"] for item in related]
    assert title_match.id in ids
    assert two_body_terms.id in ids
    assert one_body_term.id not in ids
    assert generic_title.id not in ids
    assert legal_page.id not in ids
    assert github_page.id not in ids
    assert evidence.id not in ids

    # Generic terms alone ("sarvam", "ai", "platform") never match.
    assert await chunk_repo.related_documents(db_session, [evidence.id], query="Sarvam AI platform") == []


async def test_third_party_evidence_is_dropped_when_official_evidence_exists(
    db_session, indexed_doc
):
    from app.db.models import DocumentChunk

    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    third_party_source = Source(
        url="https://example.com/blog",
        domain="example.com",
        title="Third-party blog",
        category="blog",
        source_type="website",
        reliability="third_party",
    )
    db_session.add(third_party_source)
    await db_session.flush()
    blog_doc = Document(
        source_id=third_party_source.id,
        canonical_url="https://example.com/blog/sarvam-999b",
        original_url="https://example.com/blog/sarvam-999b",
        title="Sarvam-999B review",
        category="blog",
        language="en-IN",
    )
    db_session.add(blog_doc)
    await db_session.flush()
    blog_version = DocumentVersion(
        document_id=blog_doc.id,
        version_number=1,
        content="# Sarvam-999B\n\nSarvam-999B is a third-party model with a 128K context window.",
        content_hash="blog-1",
        indexed_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
    )
    db_session.add(blog_version)
    await db_session.flush()
    blog_doc.current_version_id = blog_version.id
    db_session.add(
        DocumentChunk(
            document_id=blog_doc.id,
            version_id=blog_version.id,
            chunk_index=0,
            heading_path="Sarvam-999B",
            content="Sarvam-999B is a third-party model with a 128K context window.",
            embedding=make_embedding(0.4),
            token_count=20,
        )
    )
    await db_session.commit()

    client = SarvamClient(api_key="k", transport=httpx.MockTransport(_script_sarvam()))
    service = ChatService(db_session, sarvam_client=client)
    response = await service.answer(
        ChatRequest(question="What is the Sarvam 105B context window?", response_language="en-IN")
    )

    assert response.citations
    assert all(citation.document_id == document.id for citation in response.citations)
    assert all("Sarvam-999B" not in (citation.snippet or "") for citation in response.citations)


async def test_english_chat_returns_grounded_answer_with_citations(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    client = SarvamClient(api_key="k", transport=httpx.MockTransport(_script_sarvam()))
    service = ChatService(db_session, sarvam_client=client)

    response = await service.answer(
        ChatRequest(question="What is the Sarvam 105B context window?", response_language="en-IN")
    )

    assert response.provider_used is True
    assert response.response_language == "en-IN"
    assert response.retrieval_metadata.query_translated is False
    assert response.retrieval_metadata.evidence_count >= 1
    assert response.retrieval_metadata.sufficient_evidence is True
    assert response.retrieval_metadata.confidence is not None
    assert response.retrieval_metadata.confidence.level in ("low", "medium", "high")
    assert response.follow_up_questions, "follow-up suggestions are returned"
    assert len(response.follow_up_questions) <= 3
    assert response.citations, "citations must be built from retrieval records"
    citation = response.citations[0]
    assert citation.url == "https://docs.sarvam.ai/api/token-factory/models/sarvam-105b"
    assert citation.document_id == document.id
    assert citation.version_id == version.id
    assert citation.version_number == 1
    assert citation.indexed_at is not None
    assert citation.evidence_id.startswith("E")


async def test_pronoun_follow_up_uses_history_entities_for_retrieval(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/v2/embeddings":
            body = json.loads(request.content)
            n = len(body["input"])
            # Orthogonal vectors: the follow-up itself matches nothing; only the
            # history question's entities/keywords can retrieve the document.
            return httpx.Response(
                200,
                json={
                    "object": "list",
                    "model": "embeddinggemma-2",
                    "data": [
                        {"object": "embedding", "index": i, "embedding": orthogonal_embedding()}
                        for i in range(n)
                    ],
                },
            )
        if path == "/v2/chat/completions":
            return chat_response("It has a 128K context window [E1].")
        return httpx.Response(404, json={"error": {"code": "not_found_error"}})

    client = SarvamClient(api_key="k", transport=httpx.MockTransport(handler))
    service = ChatService(db_session, sarvam_client=client)
    from app.schemas.chat import ChatTurn

    response = await service.answer(
        ChatRequest(
            question="How many voices does it have?",
            response_language="en-IN",
            history=[
                ChatTurn(
                    question="What is the Sarvam 105B context window?",
                    answer="Sarvam 105B has a 128K context window [E1].",
                )
            ],
        )
    )

    assert response.retrieval_metadata.sufficient_evidence is True
    assert response.retrieval_metadata.evidence_count >= 1
    assert response.citations


async def test_hindi_question_uses_translation_for_retrieval(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    calls: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/v2/embeddings":
            body = json.loads(request.content)
            calls.setdefault("embed_inputs", []).extend(body["input"])
        if path == "/translate":
            body = json.loads(request.content)
            calls["translate"] = body
        return _script_sarvam()(request)

    client = SarvamClient(api_key="k", transport=httpx.MockTransport(handler))
    service = ChatService(db_session, sarvam_client=client)

    response = await service.answer(
        ChatRequest(
            question="सरवम 105B की context window क्या है?",
            response_language="hi-IN",
        )
    )

    assert response.detected_language == "hi-IN"
    assert response.response_language == "hi-IN"
    assert response.retrieval_metadata.query_translated is True
    assert response.retrieval_metadata.translated_query
    assert calls["translate"]["model"] == "sarvam-translate:v1"
    assert calls["translate"]["source_language_code"] == "hi-IN"
    # Both original and translated queries were embedded.
    assert len(calls["embed_inputs"]) >= 2
    assert any("task: search result | query:" in item for item in calls["embed_inputs"])
    assert response.citations


async def test_insufficient_evidence_abstains_without_calling_the_llm(db_session, indexed_doc):
    document, version = indexed_doc
    # Orthogonal embeddings: no meaningful similarity to any constant query vector.
    await _seed_chunks(db_session, version, vectors=[orthogonal_embedding(), orthogonal_embedding()])

    llm_called = {"n": 0}

    # The mock translation also avoids keyword overlap: neither the original
    # nor the translated query may retrieve this content.
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/chat/completions":
            llm_called["n"] += 1
        return _script_sarvam(translated="frobnicate quux zizzle plugh")(request)

    client = SarvamClient(api_key="k", transport=httpx.MockTransport(handler))
    service = ChatService(db_session, sarvam_client=client)
    response = await service.answer(
        ChatRequest(question="xyzzy plugh grue bazola quux", response_language="ta-IN")
    )

    assert response.provider_used is False
    assert response.citations == []
    assert response.retrieval_metadata.sufficient_evidence is False
    assert response.retrieval_metadata.confidence is not None
    assert response.retrieval_metadata.confidence.level == "none"
    assert response.follow_up_questions == [], "no follow-ups when nothing is cited"
    assert llm_called["n"] == 0, "no generation call on the abstention path"
    assert "அட்டவணைப்படுத்தப்பட்ட" in response.answer  # localized abstention copy


async def test_provider_not_configured_raises_clean_error(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    client = SarvamClient(api_key="")  # not configured
    service = ChatService(db_session, sarvam_client=client)
    with pytest.raises(SarvamError) as exc:
        await service.answer(ChatRequest(question="What is Sarvam 105B?", response_language="en-IN"))
    assert exc.value.code == "provider_not_configured"


async def _seed_voice_model_docs(db_session) -> tuple[Document, Document]:
    """A Bulbul TTS page with eight chunks and a Saaras ASR page with one.

    The Bulbul chunks carry the same embedding as the (mocked) query vector, so
    they dominate the fused ranking; the Saaras chunk is orthogonal and would
    never reach the evidence set without entity-aware retrieval.
    """
    from app.db.models import DocumentChunk

    source = Source(
        url="https://docs.sarvam.ai/",
        domain="docs.sarvam.ai",
        title="Sarvam Docs",
        category="documentation",
        source_type="index",
        reliability="official",
    )
    db_session.add(source)
    await db_session.flush()

    documents: list[Document] = []
    for title, category, url in [
        ("Bulbul: Text-to-Speech", "model_doc", "https://docs.sarvam.ai/api/models/bulbul"),
        ("Saaras: Speech-to-Text", "model_doc", "https://docs.sarvam.ai/api/models/saaras"),
    ]:
        document = Document(
            source_id=source.id,
            canonical_url=url,
            original_url=url,
            title=title,
            category=category,
            language="en-IN",
        )
        db_session.add(document)
        await db_session.flush()
        version = DocumentVersion(
            document_id=document.id,
            version_number=1,
            content=f"# {title}\n\nModel documentation.",
            content_hash=f"hash-{title}",
            indexed_at=datetime(2026, 12, 2, tzinfo=timezone.utc),
        )
        db_session.add(version)
        await db_session.flush()
        document.current_version_id = version.id
        documents.append(document)
    await db_session.flush()

    bulbul_content = "Bulbul is a text-to-speech model family for Indian languages."
    for i in range(8):
        db_session.add(
            DocumentChunk(
                document_id=documents[0].id,
                version_id=documents[0].current_version_id,
                chunk_index=i,
                heading_path="Overview",
                content=f"{bulbul_content} Variant {i}.",
                embedding=make_embedding(0.4),
                token_count=20,
            )
        )
    db_session.add(
        DocumentChunk(
            document_id=documents[1].id,
            version_id=documents[1].current_version_id,
            chunk_index=0,
            heading_path="Overview",
            content="Saaras is an automatic speech recognition model that transcribes speech to text.",
            embedding=orthogonal_embedding(),
            token_count=20,
        )
    )
    await db_session.commit()
    return documents[0], documents[1]


async def test_comparison_question_retrieves_evidence_for_both_entities(db_session):
    bulbul_doc, saaras_doc = await _seed_voice_model_docs(db_session)
    client = SarvamClient(api_key="k", transport=httpx.MockTransport(_script_sarvam()))
    service = ChatService(db_session, sarvam_client=client)

    response = await service.answer(
        ChatRequest(
            question="What is the difference between Saaras and Bulbul?",
            response_language="en-IN",
        )
    )

    cited_documents = {c.document_id for c in response.citations}
    assert saaras_doc.id in cited_documents, "Saaras evidence must reach the model"
    assert bulbul_doc.id in cited_documents, "Bulbul evidence must reach the model"
    assert response.retrieval_metadata.sufficient_evidence is True


async def test_misspelled_entity_still_retrieves_evidence(db_session):
    """Regression: the question said 'saras' but the documentation spells it
    'Saaras'. The index's own titles must rescue the spelling before the
    model ever sees the evidence."""
    bulbul_doc, saaras_doc = await _seed_voice_model_docs(db_session)
    client = SarvamClient(api_key="k", transport=httpx.MockTransport(_script_sarvam()))
    service = ChatService(db_session, sarvam_client=client)

    response = await service.answer(
        ChatRequest(
            question="what is the difference between saras and bulbul",
            response_language="en-IN",
        )
    )

    cited_documents = {c.document_id for c in response.citations}
    assert saaras_doc.id in cited_documents, "the canonical spelling must rescue the misspelling"
    assert bulbul_doc.id in cited_documents


async def test_repeated_question_uses_cached_embedding(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    embed_inputs: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v2/embeddings":
            body = json.loads(request.content)
            embed_inputs.extend(body["input"])
        return _script_sarvam()(request)

    client = SarvamClient(api_key="k", transport=httpx.MockTransport(handler))
    service = ChatService(db_session, sarvam_client=client)

    question = "What is the Sarvam 105B context window?"
    first = await service.answer(ChatRequest(question=question, response_language="en-IN"))
    second = await service.answer(ChatRequest(question=question, response_language="en-IN"))

    assert first.citations and second.citations, "both answers must be grounded"
    # The provider embedded the question exactly once; the re-ask was cached.
    assert sum(1 for item in embed_inputs if question in item) == 1


async def test_translation_and_embedding_run_concurrently(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)

    # Each external call reports its in-flight window; the 150ms sleep makes
    # the overlap unmistakable if (and only if) the calls truly run in parallel.
    windows: dict[str, list[tuple[float, float]]] = {"embeddings": [], "translate": []}

    async def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path in ("/v2/embeddings", "/translate"):
            start = time.perf_counter()
            await asyncio.sleep(0.15)
            key = "embeddings" if path == "/v2/embeddings" else "translate"
            windows[key].append((start, time.perf_counter()))
        return _script_sarvam(translated="What is the Sarvam 105B context window?")(request)

    client = SarvamClient(api_key="k", transport=httpx.MockTransport(handler))
    service = ChatService(db_session, sarvam_client=client)

    response = await service.answer(
        ChatRequest(
            question="सरवम 105B की context window क्या है?",
            response_language="hi-IN",
        )
    )

    assert response.citations
    assert windows["embeddings"] and windows["translate"]
    embed_start, embed_end = windows["embeddings"][0]
    translate_start, translate_end = windows["translate"][0]
    # Each call was still in flight when the other started: they overlapped.
    assert embed_start < translate_end, "embedding and translation must overlap"
    assert translate_start < embed_end


async def test_empty_knowledge_base_abstains(db_session):
    client = SarvamClient(api_key="k", transport=httpx.MockTransport(_script_sarvam()))
    service = ChatService(db_session, sarvam_client=client)
    response = await service.answer(ChatRequest(question="What is Sarvam 105B?", response_language="bn-IN"))
    assert response.retrieval_metadata.sufficient_evidence is False
    assert response.citations == []
    assert response.provider_used is False


async def test_model_sentinel_takes_clean_abstention_path(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    client = SarvamClient(
        api_key="test",
        transport=httpx.MockTransport(_script_sarvam(answer="INSUFFICIENT_EVIDENCE")),
    )
    service = ChatService(db_session, sarvam_client=client)
    response = await service.answer(
        ChatRequest(question="What is Sarvam 105B?", response_language="en-IN")
    )
    assert response.retrieval_metadata.sufficient_evidence is False
    assert response.citations == []
    assert response.related_documents == []
    assert response.provider_used is False
    assert "could not find sufficient information" in response.answer


async def test_localized_refusal_takes_clean_abstention_path(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)
    refusal = (
        "प्रदान किए गए साक्ष्य ब्लॉकों में यह जानकारी नहीं है कि Sarvam AI शादी की ड्रेस "
        "काउंसलिंग प्रदान करता है। [E1]"
    )
    client = SarvamClient(
        api_key="test",
        transport=httpx.MockTransport(_script_sarvam(answer=refusal)),
    )
    service = ChatService(db_session, sarvam_client=client)
    response = await service.answer(
        ChatRequest(
            question="क्या Sarvam AI शादी की ड्रेस काउंसलिंग करता है?",
            response_language="hi-IN",
        )
    )
    assert response.retrieval_metadata.sufficient_evidence is False
    assert response.citations == []
    assert response.provider_used is False
    assert "पर्याप्त जानकारी नहीं मिली" in response.answer


async def test_translation_failure_is_recorded_in_metadata(db_session, indexed_doc):
    document, version = indexed_doc
    await _seed_chunks(db_session, version)

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/v2/embeddings":
            body = json.loads(request.content)
            n = len(body["input"])
            return httpx.Response(
                200,
                json={
                    "object": "list",
                    "model": "embeddinggemma-2",
                    "data": [
                        {"object": "embedding", "index": i, "embedding": make_embedding(0.4)}
                        for i in range(n)
                    ],
                },
            )
        if path == "/translate":
            return httpx.Response(
                400,
                json={"error": {"code": "invalid_request_error", "message": "bad request"}},
            )
        if path == "/v2/chat/completions":
            return chat_response("The Sarvam 105B context window is 128K tokens [E1].")
        return httpx.Response(404)

    client = SarvamClient(api_key="test", transport=httpx.MockTransport(handler))
    service = ChatService(db_session, sarvam_client=client)
    response = await service.answer(
        ChatRequest(question="सरवम 105B की context window क्या है?", response_language="hi-IN")
    )
    assert response.retrieval_metadata.query_translated is False
    assert response.retrieval_metadata.translation_error is not None
