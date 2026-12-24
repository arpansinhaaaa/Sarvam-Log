"""Unit tests: language detection, aliases, translation policy."""

from __future__ import annotations

import pytest

from app.services.language import detect_language, needs_translation, normalise_language


class TestDetectLanguage:
    def test_english_defaults_to_selection(self):
        assert detect_language("What is Sarvam 105B?", default="hi-IN") == "hi-IN"
        assert detect_language("What is Sarvam 105B?") == "en-IN"

    def test_hindi(self):
        assert detect_language("सरवम 105B क्या है?", default="hi-IN") == "hi-IN"

    def test_bengali(self):
        assert detect_language("সরভম API কীভাবে ব্যবহার করব?", default="bn-IN") == "bn-IN"

    def test_tamil(self):
        assert detect_language("சர்வம் API எப்படி பயன்படுத்துவது?", default="ta-IN") == "ta-IN"

    def test_punjabi(self):
        assert detect_language("ਸਰਵਮ API ਕਿਵੇਂ ਵਰਤਣਾ ਹੈ?", default="pa-IN") == "pa-IN"

    def test_devanagari_defaults_to_selected_language(self):
        # Hindi and Marathi share Devanagari; the selector resolves them.
        assert detect_language("सरवम मॉडेल्स बद्दल सांगा.", default="mr-IN") == "mr-IN"

    def test_code_mixed_question_keeps_indic_majority(self):
        assert detect_language("Sarvam 105B मॉडेल के बारे में बताइए", default="en-IN") == "hi-IN"

    def test_empty(self):
        assert detect_language("", default="ta-IN") == "ta-IN"


class TestNormaliseLanguage:
    @pytest.mark.parametrize("code", ["en-IN", "hi-IN", "bn-IN", "ta-IN", "pa-IN", "mr-IN"])
    def test_valid_codes(self, code):
        assert normalise_language(code) == code

    @pytest.mark.parametrize(
        ("alias", "expected"),
        [("en", "en-IN"), ("hi", "hi-IN"), ("bn", "bn-IN"), ("ta", "ta-IN"), ("pa", "pa-IN"), ("mr", "mr-IN")],
    )
    def test_bare_aliases(self, alias, expected):
        assert normalise_language(alias) == expected

    def test_invalid_falls_back_to_english(self):
        assert normalise_language("fr-FR") == "en-IN"
        assert normalise_language(None) == "en-IN"


class TestNeedsTranslation:
    def test_indic_needs_translation(self):
        for code in ("hi-IN", "bn-IN", "ta-IN", "pa-IN", "mr-IN"):
            assert needs_translation(code)

    def test_english_does_not(self):
        assert not needs_translation("en-IN")
