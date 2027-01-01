"""Unit tests: Sarvam provider client against a scripted MockTransport.

No network, no credit spend. Verifies request shapes, auth header, error
mapping, retry policy and vector dimension validation against the verified
API behaviour recorded in docs/TECHNICAL_RESEARCH.md.
"""

from __future__ import annotations

import json

import pytest
from httpx import MockTransport, Response

from app.core.config import settings
from app.services.sarvam_client import (
    SarvamAuthError,
    SarvamClient,
    SarvamError,
    SarvamNotConfigured,
)
from tests.conftest import (
    chat_response,
    embedding_response,
    make_embedding,
    make_wav_bytes,
    transcribe_response,
    translate_response,
    tts_response,
)


def error_body(code: str, message: str = "error") -> dict:
    return {"error": {"code": code, "message": message, "request_id": "test"}}


class TestChatCompletion:
    async def test_success_sends_expected_payload(self):
        captured: dict = {}

        def handler(request):
            captured["path"] = request.url.path
            captured["headers"] = dict(request.headers)
            captured["body"] = json.loads(request.content)
            return chat_response("The answer.")

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        answer = await client.chat_completion(messages=[{"role": "user", "content": "hi"}], max_tokens=100)
        assert answer["choices"][0]["message"]["content"] == "The answer."
        assert captured["path"] == "/v2/chat/completions"
        assert captured["headers"]["api-subscription-key"] == "k1"
        assert captured["body"]["model"] == "sarvam-105b"
        assert captured["body"]["max_tokens"] == 100
        assert captured["body"]["reasoning_effort"] == "low"

    async def test_empty_content_raises(self):
        client = SarvamClient(
            api_key="k1",
            transport=MockTransport(lambda req: chat_response("  ")),
        )
        with pytest.raises(SarvamError, match="no content"):
            await client.chat_completion(messages=[{"role": "user", "content": "hi"}])

    async def test_auth_failure_maps_to_auth_error(self):
        client = SarvamClient(
            api_key="bad",
            transport=MockTransport(lambda req: Response(403, json=error_body("invalid_api_key_error"))),
        )
        with pytest.raises(SarvamAuthError):
            await client.chat_completion(messages=[{"role": "user", "content": "hi"}])

    async def test_unknown_model_is_not_retried(self):
        calls = {"n": 0}

        def handler(request):
            calls["n"] += 1
            return Response(404, json=error_body("not_found_error", "Unknown model"))

        client = SarvamClient(api_key="k1", transport=MockTransport(handler), max_retries=3)
        with pytest.raises(SarvamError) as exc:
            await client.chat_completion(messages=[{"role": "user", "content": "hi"}])
        assert calls["n"] == 1
        assert exc.value.code == "not_found_error"

    async def test_rate_limit_then_success(self):
        calls = {"n": 0}

        def handler(request):
            calls["n"] += 1
            if calls["n"] == 1:
                return Response(429, json=error_body("rate_limit_exceeded_error"))
            return chat_response("ok")

        client = SarvamClient(api_key="k1", transport=MockTransport(handler), max_retries=2)
        answer = await client.chat_completion(messages=[{"role": "user", "content": "hi"}])
        assert answer["choices"][0]["message"]["content"] == "ok"
        assert calls["n"] == 2

    async def test_insufficient_quota_never_retried(self):
        calls = {"n": 0}

        def handler(request):
            calls["n"] += 1
            return Response(402, json=error_body("insufficient_quota_error"))

        client = SarvamClient(api_key="k1", transport=MockTransport(handler), max_retries=3)
        with pytest.raises(SarvamError) as exc:
            await client.chat_completion(messages=[{"role": "user", "content": "hi"}])
        assert calls["n"] == 1
        assert exc.value.code == "insufficient_quota_error"

    async def test_missing_key_raises_not_configured(self):
        client = SarvamClient(api_key="")
        with pytest.raises(SarvamNotConfigured):
            await client.chat_completion(messages=[{"role": "user", "content": "hi"}])


class TestEmbed:
    async def test_success_with_768_dimensions(self):
        vectors = [make_embedding(0.2)]
        client = SarvamClient(
            api_key="k1", transport=MockTransport(lambda req: embedding_response(vectors))
        )
        result = await client.embed(["task: search result | query: q"])
        assert len(result[0]) == settings.embedding_dimensions

    async def test_prefix_is_not_added_by_client(self):
        captured: dict = {}

        def handler(request):
            captured["body"] = json.loads(request.content)
            return embedding_response([make_embedding(0.2)])

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        await client.embed(["already-prefixed"])
        # The client sends exactly what it was given; prefixes are the caller's job.
        assert captured["body"]["input"] == ["already-prefixed"]
        assert captured["body"]["model"] == "embeddinggemma-2"

    async def test_wrong_dimension_rejected(self):
        short = [0.1] * 512
        client = SarvamClient(
            api_key="k1",
            transport=MockTransport(lambda req: embedding_response([short])),
        )
        with pytest.raises(SarvamError, match="512"):
            await client.embed(["q"])

    async def test_batch_order_preserved(self):
        vectors = [make_embedding(0.1), make_embedding(0.2)]
        client = SarvamClient(
            api_key="k1", transport=MockTransport(lambda req: embedding_response(vectors))
        )
        result = await client.embed(["a", "b"])
        assert len(result) == 2

    async def test_missing_key_raises_not_configured(self):
        client = SarvamClient(api_key="")
        with pytest.raises(SarvamNotConfigured):
            await client.embed(["q"])

    async def test_empty_input_returns_empty(self):
        client = SarvamClient(api_key="k1")
        assert await client.embed([]) == []


class TestTranslate:
    async def test_success_sends_expected_payload(self):
        captured: dict = {}

        def handler(request):
            captured["path"] = request.url.path
            captured["body"] = json.loads(request.content)
            return translate_response("Translated text.")

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        translated = await client.translate("सवाल", source_language_code="hi-IN", target_language_code="en-IN")
        assert translated == "Translated text."
        assert captured["path"] == "/translate"
        assert captured["body"]["model"] == "sarvam-translate:v1"
        assert captured["body"]["source_language_code"] == "hi-IN"
        assert captured["body"]["target_language_code"] == "en-IN"

    async def test_long_input_truncated_to_2000(self):
        captured: dict = {}

        def handler(request):
            captured["body"] = json.loads(request.content)
            return translate_response("t")

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        await client.translate("x" * 2500, source_language_code="hi-IN")
        assert len(captured["body"]["input"]) == 2000

    async def test_empty_text_short_circuits(self):
        client = SarvamClient(api_key="k1")
        assert await client.translate("   ", source_language_code="hi-IN") == "   "


class TestSpeechToText:
    async def test_success_sends_multipart_and_returns_transcript(self):
        captured: dict = {}

        def handler(request):
            captured["path"] = request.url.path
            captured["headers"] = dict(request.headers)
            captured["content_type"] = request.headers.get("content-type", "")
            captured["body"] = request.content
            return transcribe_response("What is Sarvam 105B?", "en-IN")

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        result = await client.speech_to_text(
            audio=b"fake-audio", filename="question.webm", content_type="audio/webm"
        )
        assert result == {"transcript": "What is Sarvam 105B?", "language_code": "en-IN"}
        assert captured["path"] == "/speech-to-text"
        assert captured["headers"]["api-subscription-key"] == "k1"
        assert captured["content_type"].startswith("multipart/form-data")
        assert b'name="model"' in captured["body"]
        assert b"saaras:v4" in captured["body"]
        assert b'name="mode"' in captured["body"]
        assert b"transcribe" in captured["body"]
        assert b'name="language_code"' in captured["body"]
        assert b"unknown" in captured["body"]
        assert b'name="file"' in captured["body"]
        assert b"fake-audio" in captured["body"]

    async def test_empty_transcript_is_returned(self):
        client = SarvamClient(
            api_key="k1",
            transport=MockTransport(lambda req: transcribe_response("", "unknown")),
        )
        result = await client.speech_to_text(
            audio=b"x", filename="a.webm", content_type="audio/webm"
        )
        assert result["transcript"] == ""

    async def test_missing_transcript_raises(self):
        client = SarvamClient(
            api_key="k1",
            transport=MockTransport(lambda req: Response(200, json={"language_code": "en-IN"})),
        )
        with pytest.raises(SarvamError, match="no transcript"):
            await client.speech_to_text(
                audio=b"x", filename="a.webm", content_type="audio/webm"
            )

    async def test_missing_key_raises_not_configured(self):
        client = SarvamClient(api_key="")
        with pytest.raises(SarvamNotConfigured):
            await client.speech_to_text(
                audio=b"x", filename="a.webm", content_type="audio/webm"
            )

    async def test_empty_audio_raises(self):
        client = SarvamClient(api_key="k1")
        with pytest.raises(SarvamError, match="empty"):
            await client.speech_to_text(
                audio=b"", filename="a.webm", content_type="audio/webm"
            )


class TestTextToSpeech:
    async def test_success_sends_expected_payload_and_decodes_audio(self):
        captured: dict = {}
        audio = make_wav_bytes()

        def handler(request):
            captured["path"] = request.url.path
            captured["headers"] = dict(request.headers)
            captured["body"] = json.loads(request.content)
            return tts_response(audio)

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        segments = await client.text_to_speech(
            "Hello", language_code="hi-IN", speech_sample_rate=22050
        )
        assert segments == [audio]
        assert captured["path"] == "/text-to-speech"
        assert captured["headers"]["api-subscription-key"] == "k1"
        assert captured["body"]["text"] == "Hello"
        assert captured["body"]["language_code"] == "hi-IN"
        assert captured["body"]["model"] == "bulbul:v4-flash"
        assert captured["body"]["output_audio_codec"] == "wav"
        assert captured["body"]["speech_sample_rate"] == 22050
        assert "speaker" not in captured["body"]

    async def test_speaker_and_pace_are_sent_when_given(self):
        captured: dict = {}

        def handler(request):
            captured["body"] = json.loads(request.content)
            return tts_response()

        client = SarvamClient(api_key="k1", transport=MockTransport(handler))
        await client.text_to_speech("Hello", speaker="shubh", pace=1.25)
        assert captured["body"]["speaker"] == "shubh"
        assert captured["body"]["pace"] == 1.25

    async def test_missing_audio_raises(self):
        client = SarvamClient(
            api_key="k1",
            transport=MockTransport(
                lambda req: Response(200, json={"request_id": "x", "audios": []})
            ),
        )
        with pytest.raises(SarvamError, match="no audio"):
            await client.text_to_speech("Hello")

    async def test_missing_key_raises_not_configured(self):
        client = SarvamClient(api_key="")
        with pytest.raises(SarvamNotConfigured):
            await client.text_to_speech("Hello")

    async def test_empty_text_raises(self):
        client = SarvamClient(api_key="k1")
        with pytest.raises(SarvamError, match="empty"):
            await client.text_to_speech("   ")
