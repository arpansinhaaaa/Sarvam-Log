"""Application configuration.

All settings come from environment variables (or a local .env file for development).
Secrets are never hardcoded and never reach the frontend.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Environment ---
    environment: str = "development"  # development | test | staging | production

    # --- Database ---
    # Accepts:
    #   sqlite+aiosqlite:///...                     (local dev / tests)
    #   postgresql://...  postgres://...            (as Neon and most hosts give it)
    #   postgresql+asyncpg://...                    (explicit driver form)
    # Plain PostgreSQL strings are normalised to the asyncpg driver automatically.
    database_url: str = "sqlite+aiosqlite:///./sarvam_intelligence_dev.db"
    db_echo: bool = False

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalise_database_url(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        url = value.strip().strip('"').strip("'")
        if url.startswith("postgres://"):
            return "postgresql+asyncpg://" + url[len("postgres://") :]
        if url.startswith("postgresql://"):
            return "postgresql+asyncpg://" + url[len("postgresql://") :]
        if url.startswith("postgresql+psycopg://"):
            return "postgresql+asyncpg://" + url[len("postgresql+psycopg://") :]
        return url

    # --- Sarvam AI provider ---
    sarvam_api_key: str = ""
    sarvam_api_base_url: str = "https://api.sarvam.ai"
    sarvam_chat_model: str = "sarvam-105b"
    sarvam_embedding_model: str = "embeddinggemma-2"
    sarvam_translation_model: str = "sarvam-translate:v1"
    sarvam_speech_model: str = "saaras:v4"
    sarvam_tts_model: str = "bulbul:v4-flash"
    # Empty keeps the provider's default speaker for the chosen model.
    sarvam_tts_speaker: str = ""
    sarvam_tts_sample_rate: int = 22050
    sarvam_timeout_seconds: float = 60.0
    # Conservative retry budget for serverless execution (Vercel Hobby caps a
    # function at 300s); the chat route also enforces an overall deadline.
    sarvam_max_retries: int = 2

    # --- Admin ---
    admin_api_token: str = ""

    # --- Operations ---
    # Optional webhook POSTed when an ingestion run finishes with errors or fails.
    alert_webhook_url: str = ""
    # Optional Redis URL for a shared rate-limit window across multiple workers.
    # Empty keeps the in-process limiter (single-worker deployments).
    redis_url: str = ""
    site_url: str = "https://sarvamlog.mrsinhaaaa.in"
    # Short TTL for the browse list-endpoint cache (seconds; 0 disables).
    browse_cache_ttl_seconds: int = 30

    # --- CORS ---
    frontend_url: str = "http://localhost:5173"

    # --- Ingestion ---
    ingestion_max_pages_per_run: int = 200
    ingestion_concurrency: int = 4
    ingestion_request_delay_seconds: float = 1.0
    ingestion_timeout_seconds: float = 20.0
    ingestion_max_content_bytes: int = 2_000_000
    ingestion_max_retries: int = 3
    # Hard watchdog per page: a hung fetch, DB call or extractor can never
    # stall an entire run; the page is skipped and logged after this many
    # seconds.
    ingestion_page_timeout_seconds: float = 180.0
    ingestion_summarize_with_llm: bool = False
    crawler_user_agent: str = (
        "SarvamLogBot/0.1 (+https://github.com/arpan-sinha/sarvam-intelligence; "
        "independent community project; respects robots.txt)"
    )

    # --- Scheduler (optional; GitHub Actions is the default trigger) ---
    scheduler_enabled: bool = False
    scheduler_interval_minutes: int = 30

    # --- GitHub ---
    github_token: str = ""

    # --- Retrieval and chat ---
    # Completion budget for one grounded answer. sarvam-105b's reasoning
    # tokens share this budget: a routine cited answer needs ~3000
    # completion tokens (2624 reasoning + answer), and dense-evidence
    # questions (privacy policy, announcements) exceeded 4000 in the first
    # full benchmark (6/120 questions). Smaller budgets starve the answer
    # entirely (finish_reason "length", empty content).
    chat_max_tokens: int = 8000
    chat_temperature: float = 0.2
    # Overall deadline for one chat request. Kept below Vercel's 300s Hobby
    # function limit so a slow provider or retry chain returns a clean 504
    # instead of being killed by the platform.
    chat_timeout_seconds: float = 240.0
    retrieval_top_k: int = 20
    retrieval_evidence_limit: int = 6
    retrieval_min_cosine: float = 0.30
    rrf_k: int = 60
    embedding_dimensions: int = 768
    embedding_batch_size: int = 32

    # --- Rate limits (requests per minute, per client IP) ---
    chat_rate_limit_per_minute: int = 10
    feedback_rate_limit_per_minute: int = 5
    answers_rate_limit_per_minute: int = 10
    transcribe_rate_limit_per_minute: int = 10
    tts_rate_limit_per_minute: int = 10

    # --- Request limits ---
    max_question_length: int = 2000
    max_feedback_length: int = 1000
    # Voice clips are capped at 30 seconds by the Sarvam REST API; this is a
    # defensive upload ceiling (bytes), not a duration check. Kept below
    # Vercel's 4.5 MB default request body limit (multipart overhead included).
    transcribe_max_bytes: int = 4 * 1024 * 1024
    # Defensive ceiling for answer text sent to text-to-speech.
    tts_max_chars: int = 12_000

    @property
    def frontend_origins(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_url.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
