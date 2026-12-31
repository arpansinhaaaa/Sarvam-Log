# Sarvam Log

A developer intelligence and discovery platform for Sarvam AI. Independent, continuously
updated and multilingual, it makes Sarvam AI's public technical ecosystem easier to explore,
understand and build with.

**This is an independent, community-built project created by Arpan Sinha. It is not an official
Sarvam AI product and is not endorsed by or affiliated with Sarvam AI. It works exclusively
with publicly available Sarvam information.**

Sarvam Log crawls approved public sources (the Sarvam website, blog, API
documentation, API reference, pricing, legal pages, the public changelog and public GitHub
repositories), maintains a versioned knowledge base in PostgreSQL with pgvector, and answers
developer questions with evidence-grounded responses and citations in six languages.

- Ask a question in English, Hindi, Bengali, Tamil, Punjabi or Marathi.
- Ask by voice: record a short clip and review the transcript before asking. Audio is processed by Sarvam AI and is not stored by Sarvam Log.
- Listen to answers: Sarvam text-to-speech with play, pause, stop, progress, elapsed time and 1x/1.25x/1.5x/2x speed. Audio is generated on demand and reused for the current answer.
- Get an answer grounded in retrieved evidence, with citations linking to the original sources.
- Explore Sarvam models, APIs, recent announcements and documentation changes.
- Watch the knowledge base update itself as public sources change.

## What's next

The active work queue lives in [NEXT.md](NEXT.md). Internal planning documents
(PRD, Architecture, Rules, docs/) are kept locally and are not part of this
repository.

## Repository structure

```text
├── frontend/               React + TypeScript + Vite + Tailwind web app
│   └── src/
│       ├── components/     Reusable UI components
│       ├── layouts/       App shell and navigation
│       ├── pages/         Ask, Updates, Models, APIs, Changes, Sources, About
│       ├── hooks/         Data-fetching and state hooks
│       ├── services/      Backend API client (all browser-to-backend calls)
│       ├── types/         Shared TypeScript types
│       ├── utils/         Formatting helpers
│       └── styles/        Design tokens (Tailwind v4 CSS-first)
├── backend/
│   ├── app/
│   │   ├── api/routes/    FastAPI route handlers (thin)
│   │   ├── core/          Config, logging, security, rate limiting
│   │   ├── schemas/       Pydantic request/response models
│   │   ├── services/      Business logic: Sarvam client, RAG, retrieval, citations
│   │   ├── ingestion/     Source registry, discovery, fetcher, extraction,
│   │   │                  versioning, chunking, indexing, scheduler
│   │   ├── db/            SQLAlchemy models, session, repositories, migrations
│   │   └── main.py        App factory and wiring
│   ├── alembic/           Versioned database migrations
│   └── tests/             Pytest suite (providers mocked)
├── eval/                  120-question evaluation benchmark
├── scripts/               Operational helper scripts
├── .github/workflows/     Scheduled ingestion workflow
├── .env.example           Environment variable reference (no real secrets)
├── NEXT.md                Active work queue
```

## Prerequisites

- Python 3.12+ (verified on 3.14)
- Node.js 20+ (verified on 22) with npm
- PostgreSQL 16+ with the `pgvector` extension for production; SQLite is used for local
  development and tests (permitted by the PRD)

## Backend setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt   # runtime + local SQLite/pytest; use requirements.txt for deployment
cp ../.env.example .env        # then edit .env; never commit it
alembic upgrade head           # create the schema
uvicorn app.main:app --reload --port 8000
```

The API is now at http://localhost:8000 with interactive OpenAPI docs at `/docs`.

First run: seed the source registry and run one ingestion pass.

```bash
python -m app.ingestion.seed_registry
python -m app.ingestion.run_once
```

`SARVAM_API_KEY` is required for embeddings and answer generation. Without a key the API
starts, health and browse endpoints work, and chat returns an explicit
"provider not configured" error rather than faking results.

## Frontend setup

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, proxies /api to the backend
```

## Environment variables

See [.env.example](.env.example) for the full list and defaults. Key variables:

| Variable | Purpose |
|---|---|
| `SARVAM_API_KEY` | Sarvam AI key (server-side only; never in the frontend) |
| `SARVAM_SPEECH_MODEL` | Speech-to-text model for voice questions (default `saaras:v4`) |
| `SARVAM_TTS_MODEL` | Text-to-speech model for Listen (default `bulbul:v4-flash`) |
| `SARVAM_TTS_SPEAKER` | Optional text-to-speech speaker override (empty uses the model default) |
| `SARVAM_TTS_SAMPLE_RATE` | Text-to-speech sample rate in Hz (default `22050`) |
| `DATABASE_URL` | `postgresql+asyncpg://...` in production; SQLite locally |
| `ADMIN_API_TOKEN` | Strong token protecting `/api/admin/*` |
| `FRONTEND_URL` | Allowed CORS origins |
| `SCHEDULER_ENABLED` | Optional in-process ingestion scheduler |
| `ALERT_WEBHOOK_URL` | Optional webhook POSTed when an ingestion run finishes with errors or fails |
| `REDIS_URL` | Optional Redis URL for a shared rate-limit window across workers |

## API endpoints

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/health` | Public |
| POST | `/api/chat` | Public, rate-limited |
| POST | `/api/transcribe` | Public, rate-limited |
| POST | `/api/tts` | Public, rate-limited |
| GET | `/api/models` | Public |
| GET | `/api/updates` | Public |
| GET | `/api/updates/{id}` | Public |
| GET | `/api/sources` | Public |
| GET | `/api/sources/{id}` | Public |
| GET | `/api/changes` | Public |
| GET | `/api/changes/{id}` | Public |
| POST | `/api/feedback` | Public, rate-limited |
| POST | `/api/admin/sync` | Admin token |
| GET | `/api/admin/sync/status` | Admin token |

## Testing

```bash
cd backend && pytest                 # backend suite (Sarvam providers mocked)
cd frontend && npm run typecheck && npm run test && npm run build
```

The evaluation benchmark (120 questions, 20 per language) lives in `eval/` with a runner that
executes against a running backend.

## Deployment

Vercel Services (one project with a Vite `frontend` service and a FastAPI `backend` service), Neon PostgreSQL with pgvector, and GitHub Actions running scheduled ingestion directly against Neon. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the full Vercel setup, environment variables and limits.

## Status and limitations

Status and remaining work are tracked in [NEXT.md](NEXT.md). Currently blocking a live
deployment: a Sarvam `SARVAM_API_KEY`, and the production hosting decision. No paid
infrastructure is provisioned without the owner's approval.

## License and attribution

This project is an independent community effort. "Sarvam", Sarvam product names and model
names belong to Sarvam AI; all indexed content remains the property of its original publishers
and is surfaced here only as publicly available reference material with citations.
