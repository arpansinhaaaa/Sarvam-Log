"""Unit tests: prompt construction, injection defence, marker extraction."""

from __future__ import annotations

import json

from app.db.repositories.chunks import RetrievedChunk
from app.schemas.chat import ChatTurn
from app.services.answer_generation import (
    AnswerGenerationService,
    build_evidence,
    is_insufficient_answer,
    system_prompt,
    used_markers,
)
from tests.conftest import chat_response


def evidence(eid: str, content: str = "Sarvam 105B has a 128K context window.") -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"c-{eid}",
        document_id=f"d-{eid}",
        version_id=f"v-{eid}",
        chunk_index=0,
        heading_path="Overview",
        content=content,
        document_title="Sarvam 105B docs",
        canonical_url=f"https://docs.sarvam.ai/x/{eid}",
        document_category="model_doc",
        source_title="Docs",
        source_category="documentation",
        reliability="official",
        version_number=2,
        evidence_id=eid,
    )


class TestSystemPrompt:
    def test_contains_response_language(self):
        prompt = system_prompt("ta-IN")
        assert "ta-IN" in prompt
        assert "Tamil" in prompt

    def test_injection_defence_rules_present(self):
        prompt = system_prompt("en-IN")
        assert "UNTRUSTED" in prompt
        assert "only from the supplied evidence" in prompt.lower() or "Answer factual questions about Sarvam AI ONLY from the supplied evidence" in prompt

    def test_scope_guardrail_present(self):
        prompt = system_prompt("en-IN")
        assert "not about Sarvam AI" in prompt
        assert "two to three sentences" in prompt
        assert "at most one or two evidence blocks" in prompt

    def test_length_guardrail_present(self):
        prompt = system_prompt("en-IN")
        assert "three to six sentences" in prompt
        assert "Never pad an answer with tangential background" in prompt

    def test_answer_structure_rules_present(self):
        prompt = system_prompt("en-IN")
        # Answer-first, synthesized, no snippet dumping.
        assert "Lead with the answer" in prompt
        assert "do not dump or paraphrase retrieved snippets" in prompt
        # Markdown structure with comparison tables for comparison questions.
        assert "Markdown comparison table first" in prompt
        assert 'write "not documented"' in prompt
        # Citations sit next to the claims they support.
        assert "immediately after the claim it supports" in prompt

    def test_partial_evidence_rules_present(self):
        prompt = system_prompt("en-IN")
        assert "answer with what IS documented" in prompt
        assert "naming what the indexed sources do not cover" in prompt
        assert "Never stack markers" in prompt

    def test_gfm_only_rule_present(self):
        prompt = system_prompt("en-IN")
        assert "never output raw HTML" in prompt
        assert "GitHub Flavored Markdown only" in prompt

    def test_grounding_guard_rule_present(self):
        prompt = system_prompt("en-IN")
        assert "Grounding guard" in prompt
        assert "non-official evidence" in prompt
        assert "third-party" in prompt


class TestBuildEvidence:
    def test_delimits_evidence_blocks(self):
        text = build_evidence([evidence("E1")])
        assert text.startswith("<E1 ")
        assert text.endswith("</E11>".replace("1", "")) or text.rstrip().endswith("</E1>")
        assert "Sarvam 105B has a 128K context window." in text

    def test_marks_each_block_with_its_marker(self):
        text = build_evidence([evidence("E1"), evidence("E2")])
        assert "<E1 " in text and "<E2 " in text

    def test_includes_source_reliability(self):
        text = build_evidence([evidence("E1")])
        assert 'reliability="official"' in text

    def test_escapes_titles_safely(self):
        chunk = evidence("E1")
        chunk.document_title = 'Page with "quotes"'
        text = build_evidence([chunk])
        # Double quotes inside the attribute are neutralised; the block remains parseable.
        assert "<E1 source=" in text
        assert '"quotes"' not in text
        assert "'quotes'" in text


class TestUsedMarkers:
    def test_extracts_in_order(self):
        answer = "Point one [E2]. Also [E1] matters. Again [E2]."
        assert used_markers(answer) == ["E2", "E1"]

    def test_ignores_non_evidence_brackets(self):
        assert used_markers("See [1] and [source].") == []


class TestInsufficientAnswer:
    def test_sentinel_is_detected(self):
        assert is_insufficient_answer("INSUFFICIENT_EVIDENCE") is True
        assert is_insufficient_answer("`INSUFFICIENT_EVIDENCE`") is True

    def test_localized_refusal_is_detected(self):
        assert is_insufficient_answer(
            "प्रदान किए गए साक्ष्य ब्लॉकों में यह जानकारी नहीं है कि Sarvam AI शादी की ड्रेस काउंसलिंग प्रदान करता है।"
        ) is True
        assert is_insufficient_answer(
            "கொடுக்கப்பட்ட ஆதாரங்கள் எந்தத் தகவலையும் கொண்டிருக்கவில்லை."
        ) is True

    def test_normal_answer_is_not_flagged(self):
        assert is_insufficient_answer("Sarvam 105B has a 128K context window [E1].") is False


class TestGenerate:
    async def test_disables_thinking_mode(self, sarvam_transport):
        """sarvam-105b's thinking mode shares the max_tokens budget and has
        been observed consuming it entirely on grounded RAG prompts
        (finish_reason "length", empty content); generation must disable it."""
        captured: dict = {}

        def handler(request):
            captured["body"] = json.loads(request.content)
            return chat_response("Sarvam 105B is a model. [E1]")

        client = sarvam_transport(handler)
        service = AnswerGenerationService(client=client)
        answer = await service.generate(
            question="What is Sarvam 105B?",
            evidence=[evidence("E1")],
            response_language="en-IN",
        )
        assert answer == "Sarvam 105B is a model. [E1]"
        assert captured["body"]["reasoning_effort"] is None

    async def test_includes_previous_turns_as_context(self, sarvam_transport):
        captured: dict = {}

        def handler(request):
            captured["body"] = json.loads(request.content)
            return chat_response("It is 128K tokens. [E1]")

        client = sarvam_transport(handler)
        service = AnswerGenerationService(client=client)
        await service.generate(
            question="What about its context window?",
            evidence=[evidence("E1")],
            response_language="en-IN",
            history=[
                ChatTurn(
                    question="What is Sarvam 105B?",
                    answer="Sarvam 105B is a 105B-parameter model. [E1]",
                )
            ],
        )
        user_message = captured["body"]["messages"][1]["content"]
        assert "Previous conversation (context only; not evidence)" in user_message
        assert "Previous question: What is Sarvam 105B?" in user_message
        assert "Sarvam 105B is a 105B-parameter model." in user_message
        assert "Question: What about its context window?" in user_message
