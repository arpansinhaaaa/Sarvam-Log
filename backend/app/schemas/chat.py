"""Chat request/response schemas (PRD §12, Architecture §9.1-9.2)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.common import DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES


class ChatTurn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    question: str = Field(min_length=3, max_length=2000)
    response_language: str = Field(default=DEFAULT_LANGUAGE)
    conversation_id: str | None = Field(default=None, max_length=64)
    history: list[ChatTurn] = Field(default_factory=list, max_length=6)

    @property
    def supported(self) -> bool:
        return self.response_language in SUPPORTED_LANGUAGES


class Citation(BaseModel):
    """Built by the backend from retrieval records; never invented by the model."""

    evidence_id: str  # [E1], [E2] ... marker used in the answer
    source_title: str
    url: str
    heading: str | None = None
    document_id: str
    version_id: str
    version_number: int | None = None
    publication_date: datetime | None = None
    indexed_at: datetime | None = None
    snippet: str | None = None


class Confidence(BaseModel):
    """Deterministic confidence derived from the retrieval signals."""

    level: str = "none"  # high | medium | low | none
    score: float = 0.0
    reason: str = ""


class RetrievalMetadata(BaseModel):
    retrieval_method: str = "hybrid"
    detected_language: str | None = None
    query_translated: bool = False
    translated_query: str | None = None
    translation_error: str | None = None
    candidate_count: int = 0
    evidence_count: int = 0
    sufficient_evidence: bool = True
    vector_top_score: float | None = None
    keyword_hit_count: int = 0
    confidence: Confidence | None = None


class RelatedDocument(BaseModel):
    document_id: str
    title: str
    url: str
    category: str | None = None
    last_changed_at: datetime | None = None


class ChatResponse(BaseModel):
    answer: str
    detected_language: str
    response_language: str
    citations: list[Citation] = []
    related_documents: list[RelatedDocument] = []
    retrieval_metadata: RetrievalMetadata
    conversation_id: str | None = None
    generated_at: datetime
    provider_used: bool = False  # False when the abstention path answered without the LLM
    follow_up_questions: list[str] = []
