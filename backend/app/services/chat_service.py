"""Chat orchestration: the full multilingual RAG flow (Architecture §8.1).

1. Validate the request; identify the question language.
2. Embed the original-language query.
3. Translate to English selectively; embed the translated query too.
4. Hybrid retrieval (vector + keyword) on both queries, plus one focused
   keyword search per entity term the question names.
5. RRF fusion, authority weighting, coverage-aware evidence selection.
6. Sarvam 105B grounded generation (or the explicit abstention path).
7. Backend-built citations; structured response.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.repositories import chunks as chunk_repo
from app.schemas.chat import (
    ChatRequest,
    ChatResponse,
    Citation,
    RelatedDocument,
    RetrievalMetadata,
)
from app.services.answer_generation import AnswerGenerationService, is_insufficient_answer
from app.services.citation_builder import build_citations
from app.services.embeddings import EmbeddingService
from app.services.insights import build_follow_up_questions, compute_confidence
from app.services.language import detect_language, needs_translation
from app.services.query_analysis import (
    MAX_ENTITY_TERMS,
    MIN_TERM_LENGTH,
    expand_entity_terms,
    extract_entity_terms,
    tokenize_words,
)
from app.services.ranking import (
    evidence_is_sufficient,
    fuse_and_rank,
    prefer_official_evidence,
    select_evidence,
)
from app.services.sarvam_client import SarvamClient, SarvamError
from app.services.translation import TranslationService

logger = logging.getLogger("sarvam_intelligence.chat")

# Localized abstention copy (UI copy, not model output; per-language as required
# by the PRD's six-language support).
_ABSTENTION_TEXT: dict[str, str] = {
    "en-IN": (
        "I could not find sufficient information about this in the indexed official "
        "Sarvam sources. I will not guess. Please check the official documentation "
        "(https://docs.sarvam.ai/) or rephrase the question."
    ),
    "hi-IN": (
        "अनुक्रमित आधिकारिक Sarvam स्रोतों में इस विषय पर पर्याप्त जानकारी नहीं मिली। "
        "मैं अनुमान नहीं लगाऊंगा। कृपया आधिकारिक दस्तावेज़ (https://docs.sarvam.ai/) देखें "
        "या प्रश्न को दूसरे शब्दों में पूछें।"
    ),
    "bn-IN": (
        "অনুক্রমিত অফিশিয়াল Sarvam সোর্সগুলোতে এই বিষয়ে পর্যাপ্ত তথ্য পাওয়া যায়নি। "
        "আমি অনুমান করব না। অনুগ্রহ করে অফিশিয়াল ডকুমেন্টেশন (https://docs.sarvam.ai/) দেখুন "
        "বা প্রশ্নটি অন্যভাবে করুন।"
    ),
    "ta-IN": (
        "அட்டவணைப்படுத்தப்பட்ட அதிகாரப்பூர்வ Sarvam மூலங்களில் இது பற்றிய போதுமான தகவல் "
        "இல்லை. ஊகிக்க மாட்டேன். அதிகாரப்பூர்வ ஆவணங்களை (https://docs.sarvam.ai/) "
        "பார்க்கவும் அல்லது கேள்வியை மாற்றிக் கேளுங்கள்."
    ),
    "pa-IN": (
        "ਇੰਡੈਕਸ ਕੀਤੇ ਅਧਿਕਾਰਕ Sarvam ਸਰੋਤਾਂ ਵਿੱਚ ਇਸ ਵਿਸ਼ੇ ਬਾਰੇ ਲੋੜੀਂਦੀ ਜਾਣਕਾਰੀ ਨਹੀਂ ਮਿਲੀ। "
        "ਮੈਂ ਅੰਦਾਜ਼ਾ ਨਹੀਂ ਲਗਾਵਾਂਗਾ। ਕਿਰਪਾ ਕਰਕੇ ਅਧਿਕਾਰਕ ਦਸਤਾਵੇਜ਼ (https://docs.sarvam.ai/) ਵੇਖੋ "
        "ਜਾਂ ਸਵਾਲ ਨੂੰ ਦੁਬਾਰਾ ਤਰੀਕੇ ਨਾਲ ਪੁੱਛੋ।"
    ),
    "mr-IN": (
        "अनुक्रमित अधिकृत Sarvam स्रोतांमध्ये या विषयावर पुरेशी माहिती सापडली नाही. "
        "मी अंदाज बांधणार नाही. कृपया अधिकृत दस्तऐवज (https://docs.sarvam.ai/) पहा "
        "किंवा प्रश्न वेगळ्या शब्दांत विचारा."
    ),
}


def _log_timings(stage_ms: dict[str, float], total_start: float, question: str) -> None:
    """One INFO line per chat request with the stage breakdown, so latency is
    visible on real deployments without any API contract change."""
    logger.info(
        "chat timing (ms): embed=%.0f translate=%.0f retrieve=%.0f generate=%.0f "
        "total=%.0f question=%.40r",
        stage_ms["embed"] * 1000,
        stage_ms["translate"] * 1000,
        stage_ms["retrieve"] * 1000,
        stage_ms["generate"] * 1000,
        (time.perf_counter() - total_start) * 1000,
        question,
    )


class ChatService:
    def __init__(
        self,
        db: AsyncSession,
        sarvam_client: SarvamClient | None = None,
    ) -> None:
        self.db = db
        self.client = sarvam_client or SarvamClient()
        self.embeddings = EmbeddingService(client=self.client)
        self.translation = TranslationService(client=self.client)
        self.generation = AnswerGenerationService(client=self.client)

    async def answer(self, request: ChatRequest) -> ChatResponse:
        question = request.question.strip()
        response_language = request.response_language

        # 1. Language identification. The selector is authoritative; detection
        #    covers the question text when the user has not selected.
        detected_language = detect_language(question, default=response_language)

        # 2-5. Retrieval needs a configured provider for embeddings.
        t_total = time.perf_counter()
        timings = {"embed": 0.0, "translate": 0.0, "retrieve": 0.0, "generate": 0.0}
        candidates = []
        entity_terms: list[str] = []
        translation_result = None
        translated_query = None
        translation_error: str | None = None
        vector_top: float | None = None

        if self.client.configured:
            query_vectors: list[tuple[str, list[float]]] = []

            # Round 1 — the original-language embedding and the translation
            # are independent external calls, so they run concurrently instead
            # of paying both round trips in series. Translation never raises
            # (it degrades to the original query on failure).
            translation_task = None
            t_translate = time.perf_counter()
            if needs_translation(detected_language):
                translation_task = asyncio.create_task(
                    self.translation.translate_query_to_english(question, detected_language)
                )

            t_embed = time.perf_counter()
            try:
                original_vector = await self.embeddings.embed_query(question)
                query_vectors.append(("original", original_vector))
            except SarvamError as exc:
                logger.warning("Original query embedding failed: %s", exc.code)
                if translation_task is not None:
                    await translation_task  # never raises; let the in-flight call settle
                raise
            finally:
                timings["embed"] += time.perf_counter() - t_embed

            if translation_task is not None:
                translation_result = await translation_task
                timings["translate"] = time.perf_counter() - t_translate
            if translation_result and translation_result.used and translation_result.translated:
                translated_query = translation_result.translated
            if translation_result and translation_result.error:
                translation_error = translation_result.error

            # Entity-aware retrieval (Rules.md §7): a comparison question
            # must surface evidence for every entity it names, so run one
            # focused keyword search per entity term and fuse those results
            # in with the full-question searches.
            entity_terms = extract_entity_terms(question)
            if translated_query:
                for term in extract_entity_terms(translated_query):
                    if term.lower() not in {t.lower() for t in entity_terms}:
                        entity_terms.append(term)
            # Pronoun follow-ups ("How many voices does it have?") name no
            # entity; carry the previous question's entities into retrieval so
            # the follow-up still gets coverage for the model/API being discussed.
            if request.history:
                for term in extract_entity_terms(request.history[-1].question):
                    if term.lower() not in {t.lower() for t in entity_terms}:
                        entity_terms.append(term)
            entity_terms = entity_terms[:MAX_ENTITY_TERMS]

            # Canonical spellings: questions misspell or simplify model names
            # ("saras" for the documented "Saaras"), and the index's own
            # titles are the best dictionary. Variants widen the per-entity
            # searches and the coverage guarantees; the term as typed is
            # always searched too.
            search_terms = entity_terms
            if entity_terms:
                titles = await chunk_repo.document_titles(self.db)
                vocabulary = {
                    word.lower()
                    for title in titles
                    for word in tokenize_words(title)
                    if len(word) >= MIN_TERM_LENGTH
                }
                search_terms = expand_entity_terms(entity_terms, vocabulary)

            # Round 2 — the translated embedding (external) overlaps the first
            # database search; the database session stays single-threaded.
            translated_vector_task = None
            t_embed_translated = time.perf_counter()
            if translated_query:
                translated_vector_task = asyncio.create_task(
                    self.embeddings.embed_query(translated_query)
                )

            t_retrieve = time.perf_counter()
            keyword_original = await chunk_repo.keyword_search(self.db, question, settings.retrieval_top_k)
            history_keyword = None
            if request.history:
                history_keyword = await chunk_repo.keyword_search(
                    self.db, request.history[-1].question, settings.retrieval_top_k
                )
            if translated_vector_task is not None:
                try:
                    translated_vector = await translated_vector_task
                    query_vectors.append(("translated", translated_vector))
                except SarvamError as exc:
                    logger.warning("Translated query embedding failed: %s", exc.code)
                finally:
                    timings["embed"] += time.perf_counter() - t_embed_translated

            vector_lists = []
            for _label, vector in query_vectors:
                vector_lists.append(
                    await chunk_repo.vector_search(self.db, vector, settings.retrieval_top_k)
                )
            result_lists = [*vector_lists, keyword_original]
            if history_keyword:
                result_lists.append(history_keyword)
            if translated_query:
                result_lists.append(
                    await chunk_repo.keyword_search(self.db, translated_query, settings.retrieval_top_k)
                )
            for term in search_terms:
                result_lists.append(
                    await chunk_repo.keyword_search(self.db, term, settings.retrieval_top_k)
                )

            candidates = fuse_and_rank(result_lists, k=settings.rrf_k)
            for chunk in candidates:
                if chunk.vector_score is not None and (vector_top is None or chunk.vector_score > vector_top):
                    vector_top = chunk.vector_score
            keyword_hits = sum(1 for c in candidates if c.keyword_score)
            timings["retrieve"] = time.perf_counter() - t_retrieve
        else:
            keyword_hits = 0

        sufficient = evidence_is_sufficient(
            candidates, min_cosine=settings.retrieval_min_cosine
        )

        metadata = RetrievalMetadata(
            detected_language=detected_language,
            query_translated=bool(translated_query),
            translated_query=translated_query,
            translation_error=translation_error,
            candidate_count=len(candidates),
            evidence_count=0,
            sufficient_evidence=sufficient,
            vector_top_score=vector_top,
            keyword_hit_count=keyword_hits,
        )

        # 6. Abstention path: no LLM call when evidence is insufficient.
        if not self.client.configured:
            raise SarvamError(
                "provider_not_configured",
                "Answer generation is unavailable: SARVAM_API_KEY is not configured on this deployment.",
            )
        if not sufficient:
            _log_timings(timings, t_total, question)
            answer = _ABSTENTION_TEXT.get(response_language, _ABSTENTION_TEXT["en-IN"])
            metadata.confidence = compute_confidence(
                sufficient=False,
                evidence_count=0,
                vector_top_score=vector_top,
                keyword_hit_count=keyword_hits,
                provider_used=False,
            )
            return ChatResponse(
                answer=answer,
                detected_language=detected_language,
                response_language=response_language,
                citations=[],
                related_documents=[],
                retrieval_metadata=metadata,
                conversation_id=request.conversation_id,
                generated_at=datetime.now(timezone.utc),
                provider_used=False,
                follow_up_questions=build_follow_up_questions(question, [], search_terms),
            )

        evidence = select_evidence(
            candidates,
            limit=settings.retrieval_evidence_limit,
            coverage_terms=search_terms,
        )
        # Grounding guard: when official evidence exists, third-party pages do
        # not enter the answer or its citations.
        evidence = prefer_official_evidence(evidence)
        metadata.evidence_count = len(evidence)

        # Related documents are fetched while the model generates: the
        # database is idle during the provider call, so this leaves the
        # critical path.
        related_task = asyncio.create_task(
            chunk_repo.related_documents(
                self.db,
                [c.document_id for c in evidence],
                query=translated_query or question,
            )
        )

        # 7. Grounded generation.
        t_generate = time.perf_counter()
        try:
            answer = await self.generation.generate(
                question=question,
                evidence=evidence,
                response_language=response_language,
                history=request.history,
            )
        except SarvamError:
            related_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await related_task
            raise
        finally:
            timings["generate"] = time.perf_counter() - t_generate

        # The model declined for lack of evidence (sentinel or localized
        # refusal): take the clean abstention path with no citations rather
        # than attaching evidence markers to a refusal.
        if is_insufficient_answer(answer):
            related_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await related_task
            metadata.sufficient_evidence = False
            metadata.confidence = compute_confidence(
                sufficient=False,
                evidence_count=0,
                vector_top_score=vector_top,
                keyword_hit_count=keyword_hits,
                provider_used=False,
            )
            _log_timings(timings, t_total, question)
            return ChatResponse(
                answer=_ABSTENTION_TEXT.get(response_language, _ABSTENTION_TEXT["en-IN"]),
                detected_language=detected_language,
                response_language=response_language,
                citations=[],
                related_documents=[],
                retrieval_metadata=metadata,
                conversation_id=request.conversation_id,
                generated_at=datetime.now(timezone.utc),
                provider_used=False,
                follow_up_questions=build_follow_up_questions(question, [], search_terms),
            )

        citations = build_citations(answer, evidence)
        related = await related_task
        official_evidence = sum(
            1 for chunk in evidence if (chunk.reliability or "").lower() == "official"
        )
        metadata.confidence = compute_confidence(
            sufficient=True,
            evidence_count=len(evidence),
            vector_top_score=vector_top,
            keyword_hit_count=keyword_hits,
            provider_used=True,
            official_evidence_count=official_evidence,
        )

        _log_timings(timings, t_total, question)

        related_documents = [
            RelatedDocument(
                document_id=r["id"],
                title=r["title"] or "",
                url=r["canonical_url"],
                category=r["category"],
                last_changed_at=r.get("last_changed_at"),
            )
            for r in related
        ]
        return ChatResponse(
            answer=answer,
            detected_language=detected_language,
            response_language=response_language,
            citations=citations,
            related_documents=related_documents,
            retrieval_metadata=metadata,
            conversation_id=request.conversation_id,
            generated_at=datetime.now(timezone.utc),
            provider_used=True,
            follow_up_questions=build_follow_up_questions(question, citations, search_terms),
        )
