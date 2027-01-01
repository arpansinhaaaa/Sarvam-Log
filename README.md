<div align="center">

<img src="frontend/public/og-image.png" alt="Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI" width="100%">

# Sarvam Log

### Developer Intelligence & Discovery Platform for Sarvam AI

**Explore the models, APIs, updates, research and capabilities shaping the Sarvam AI ecosystem.**

[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pgvector-4169E1?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![Sarvam AI](https://img.shields.io/badge/Powered_by-Sarvam_AI-FF6B35)](https://www.sarvam.ai)
[![Vercel](https://img.shields.io/badge/Vercel_Services-configured-000000?logo=vercel&logoColor=white)](https://vercel.com)
[![Live](https://img.shields.io/badge/Live-sarvamlog.mrsinhaaaa.in-2EA44F)](https://sarvamlog.mrsinhaaaa.in/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[**Live site**](https://sarvamlog.mrsinhaaaa.in/) · [**Repository**](https://github.com/arpansinhaaaa/Sarvam-Log) · [**Why it exists**](#why-sarvam-log) · [**Features**](#what-you-can-do) · [**Architecture**](#architecture) · [**Local setup**](#local-development) · [**Contributing**](#contributing)

</div>

> [!IMPORTANT]
> **Sarvam Log is an independent, community-built project created by [Arpan Sinha](https://mrsinhaaaa.in). It is not an official Sarvam AI product and is not endorsed by or affiliated with Sarvam AI.** It works exclusively with publicly available Sarvam information and always links back to the original sources.

---

## Table of Contents

- [Why Sarvam Log](#why-sarvam-log)
- [What you can do](#what-you-can-do)
- [Product tour](#product-tour)
- [Languages](#languages)
- [Technology stack](#technology-stack)
- [Who it is for](#who-it-is-for)
- [Architecture](#architecture)
- [How answers are grounded](#how-answers-are-grounded)
- [Screenshots](#screenshots)
- [Local development](#local-development)
- [Environment variables](#environment-variables)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Deployment overview](#deployment-overview)
- [Security and privacy](#security-and-privacy)
- [Evaluation](#evaluation)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Licence](#licence)
- [Acknowledgements](#acknowledgements)

---

## Why Sarvam Log

Sarvam AI ships fast. New models, new endpoints, new pricing, new changelog entries, new releases. That information lives across the Sarvam website, the blog, the API documentation, the API reference, the changelog, pricing and legal pages, and the public GitHub organisation. For a developer trying to answer a concrete question, that is a lot of tabs.

Sarvam Log is a single place to explore that ecosystem:

- **Discover** what models and APIs exist, what they do, and what changed.
- **Understand** capabilities through answers grounded in retrieved source material, not model memory.
- **Verify** every claim through citations that link to the exact document and version.
- **Ask in your language** — English, Hindi, Bengali, Tamil, Punjabi or Marathi — by typing or by voice.
- **Stay current** as the knowledge base re-indexes public sources and records what changed between versions.

It is built as an open, inspectable system: a FastAPI backend, a React frontend, a versioned PostgreSQL + pgvector knowledge base, and a scheduled ingestion pipeline that runs in the open on GitHub Actions.

---

## What you can do

<table>
<tr>
<td width="50%" valign="top">

### 💬 Ask

Ask a developer question in natural language and get an answer grounded in retrieved evidence. Grounded answers carry inline `[E1]`, `[E2]` markers that map to real citations, and the backend refuses to guess when the indexed sources do not contain enough information.

- Suggested starter questions
- Session history kept in your browser (last 8 questions)
- Collapsible **Sources (N)** panel with titles, sections, snippets, versions and timestamps
- Related documents for further reading
- Helpful / Not helpful / Report an issue feedback

</td>
<td width="50%" valign="top">

### 🎙️ Voice input

Record a short clip (up to 30 seconds) and review the transcript before asking. Audio is sent to Sarvam's speech-to-text model, transcribed, and never stored by Sarvam Log.

- Browser `MediaRecorder` capture with permission and device error handling
- Automatic language detection
- Clear privacy note next to the control

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔊 Listen to answers

Hear any answer read aloud with Sarvam text-to-speech, streamed as binary WAV.

- Play, pause and stop
- Progress bar, elapsed and total time
- Playback speed: 1x, 1.25x, 1.5x, 2x
- No autoplay; audio is reused for the current answer

</td>
<td width="50%" valign="top">

### 🆕 What's New

Follow updates across the ecosystem in a timeline grouped by detection date.

- Search and category filters: blog, documentation, API reference, model docs, pricing, legal, GitHub, GitHub releases, changelog
- Status badges: new, updated, release
- Source attribution, detection and publication timestamps, original links

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🧠 Models

Browse the public Sarvam model catalogue derived from indexed documentation.

- Search by name or capability
- Model ID, category, description
- Documented sections, capabilities and languages
- Indexed and last-changed timestamps, link to original docs

</td>
<td width="50%" valign="top">

### 🔌 APIs

Explore API documentation and integration guides extracted from the indexed sources.

- Search across API docs
- Endpoints and code examples with copy buttons
- Indexed timestamp and link to the original documentation

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔍 Changes

See what actually changed between stored versions of a document.

- Version-to-version comparison (`vN` → `vN+1`)
- Added and removed headings, added and removed line counts
- Expandable old/new excerpts and diff lines

</td>
<td width="50%" valign="top">

### 📚 Sources

Inspect the source registry that feeds the knowledge base.

- Category, reliability, active status and check interval
- Last checked and last successful sync timestamps
- Document count and external links

</td>
</tr>
</table>

Also built in:

- **Six languages** — English, Hindi, Bengali, Tamil, Punjabi and Marathi, selectable per question.
- **Dark and light themes** — a dark-first editorial design with a light "daylight" theme.
- **Responsive layout** — desktop navigation, mobile drawer, table-to-card fallbacks on narrow screens.
- **Accessibility** — skip link, keyboard-operable controls, ARIA attributes, focus styles.
- **SEO** — canonical URLs, Open Graph, Twitter cards, JSON-LD, `robots.txt` and `sitemap.xml` generated from `VITE_SITE_URL`.
- **Freshness indicator** — the footer shows the last successful ingestion sync from `/api/health`.

> **Not implemented yet:** user accounts, saved questions and a public write API. See [Roadmap](#roadmap).

---

## Product tour

| Route | Page | What it shows |
|---|---|---|
| `/` | **Ask** | Question composer, language pills, voice input, grounded answer, Listen control, citations, related documents, feedback |
| `/updates` | **What's New** | Timeline of new, updated and released documents |
| `/models` | **Models** | Model catalogue derived from indexed docs |
| `/apis` | **APIs** | API documentation and code examples |
| `/changes` | **Changes** | Detected changes between document versions |
| `/sources` | **Sources** | Source registry and sync status |
| `/about` | **About** | Mission, methodology and independence statement |
| `/terms` | **Terms & Attribution** | Attribution, accuracy, warranty and crawling notes |

---

## Languages

Sarvam Log supports six languages end to end — question input, retrieval, answer generation, citations and text-to-speech:

| Code | Language |
|---|---|
| `en-IN` | English |
| `hi-IN` | हिन्दी (Hindi) |
| `bn-IN` | বাংলা (Bengali) |
| `ta-IN` | தமிழ் (Tamil) |
| `pa-IN` | ਪੰਜਾਬੀ (Punjabi) |
| `mr-IN` | मराठी (Marathi) |

Indic questions are translated to English for retrieval when needed, while the answer is generated in the requested language and technical identifiers are preserved.

---

## Technology stack

<div align="center">

**Frontend**

![React](https://img.shields.io/badge/React_19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript_5.9-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_7-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?logo=tailwindcss&logoColor=white)
![React Router](https://img.shields.io/badge/React_Router_7-CA4245)
![Motion](https://img.shields.io/badge/Motion-FF5C8A)

**Backend**

![Python](https://img.shields.io/badge/Python_3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Pydantic](https://img.shields.io/badge/Pydantic_2-E92063)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy_2-D71F00)
![Alembic](https://img.shields.io/badge/Alembic-migrations-6BA539)
![httpx](https://img.shields.io/badge/httpx-async_client-2B6CB0)

**Data and intelligence**

![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![pgvector](https://img.shields.io/badge/pgvector-768d_embeddings-336791)
![Neon](https://img.shields.io/badge/Neon-Postgres-00E599)
![Sarvam AI](https://img.shields.io/badge/Sarvam_AI-models_and_APIs-FF6B35)
![trafilatura](https://img.shields.io/badge/trafilatura-extraction-4B8BBE)
![PyMuPDF](https://img.shields.io/badge/PyMuPDF-PDF_text-8B5CF6)

**Infrastructure and tooling**

![Vercel](https://img.shields.io/badge/Vercel-Services-000000?logo=vercel&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-ingestion-2088FF)
![Vitest](https://img.shields.io/badge/Vitest-tests-6E9F18)
![pytest](https://img.shields.io/badge/pytest-tests-0A9EDC)

</div>

| Layer | What is used |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 7, Tailwind CSS 4, React Router 7, Motion, `react-markdown` with `remark-gfm` and `remark-breaks`, Fraunces, Switzer, JetBrains Mono and Noto Sans Bengali/Devanagari/Gurmukhi/Tamil |
| **Backend** | Python 3.12, FastAPI, Pydantic 2 and pydantic-settings, SQLAlchemy 2 (async), Alembic, httpx, python-multipart |
| **Database** | PostgreSQL with pgvector (Neon in production), SQLite with `aiosqlite` for local development and tests |
| **Ingestion** | trafilatura, BeautifulSoup, lxml, PyMuPDF, GitHub REST API, sitemaps and `llms.txt` discovery |
| **AI** | Sarvam AI chat (`sarvam-105b`), embeddings (`embeddinggemma-2`, 768-dim), translation (`sarvam-translate:v1`), speech-to-text (`saaras:v4`), text-to-speech (`bulbul:v4-flash`) |
| **Infrastructure** | Vercel Services (one project, `frontend` and `backend` services), GitHub Actions scheduled ingestion, optional Redis for a shared rate-limit window |
| **Testing** | pytest and pytest-asyncio with mocked providers, Vitest and Testing Library |

---

## Who it is for

| Audience | How Sarvam Log helps |
|---|---|
| **Developers exploring Sarvam AI** | Find models, endpoints and code examples without hunting across docs, blog posts and GitHub. |
| **AI engineers and researchers** | Inspect how a grounded, multilingual RAG system is built, evaluated and kept fresh. |
| **Students learning about Indian AI models** | Ask questions in your own language and follow citations to primary sources. |
| **Startups evaluating Sarvam AI** | Understand capabilities, pricing pages and recent changes before committing to an integration. |
| **Developer advocates and community builders** | Point people to a single, citable, continuously updated view of the public ecosystem. |
| **People interested in the Indian AI ecosystem** | Watch what ships, what changes and what gets documented over time. |

---

## Architecture

```mermaid
flowchart LR
    subgraph Sources["Public Sarvam AI sources"]
        S1["sarvam.ai website, blog, pricing, legal"]
        S2["docs.sarvam.ai docs, API reference, changelog, llms.txt"]
        S3["github.com/sarvamai repos and releases"]
    end

    subgraph Ingestion["Ingestion pipeline — GitHub Actions, every 6 hours"]
        D["Discovery<br/>sitemaps, llms.txt, GitHub API"]
        F["Fetch<br/>robots.txt, allowlist, SSRF guard, retries"]
        E["Extract<br/>trafilatura, BeautifulSoup, PyMuPDF"]
        V["Version<br/>immutable versions, change events"]
        C["Chunk and embed<br/>embeddinggemma-2, 768-dim"]
    end

    DB[("Neon PostgreSQL<br/>+ pgvector")]

    subgraph Backend["FastAPI backend — /api/*"]
        R["Hybrid retrieval<br/>vector + keyword, RRF, authority weighting"]
        G["Grounded generation<br/>sarvam-105b"]
        TR["Translation<br/>sarvam-translate:v1"]
        STT["Speech-to-text<br/>saaras:v4"]
        TTS["Text-to-speech<br/>bulbul:v4-flash"]
    end

    subgraph Frontend["React frontend"]
        UI["Ask · What's New · Models · APIs · Changes · Sources"]
    end

    S1 --> D
    S2 --> D
    S3 --> D
    D --> F --> E --> V --> C --> DB

    UI -->|question| R
    UI -->|audio clip| STT
    UI -->|answer text| TTS
    STT -->|transcript| UI
    TTS -->|WAV stream| UI

    DB --> R
    R -->|Indic query| TR
    TR -->|English query| R
    R --> G
    G -->|answer + citations| UI
```

### Data flow in one paragraph

Public Sarvam AI sources are discovered from sitemaps, the documentation `llms.txt` index and the GitHub API. Each page is fetched politely (robots.txt, allowlist, SSRF protection, redirect validation, retries, size caps), extracted to clean text, versioned immutably, chunked, embedded with `embeddinggemma-2`, and stored in PostgreSQL with pgvector. When a developer asks a question, the backend detects the language, embeds the original query, translates it to English when needed, runs hybrid vector and keyword retrieval, fuses results with Reciprocal Rank Fusion, applies source-authority weighting and coverage-aware evidence selection, and asks `sarvam-105b` to answer strictly from the selected evidence. Citations are built by the backend from real retrieval records, never invented by the model.

---

## How answers are grounded

Sarvam Log is designed to be honest about what it knows:

1. **Language detection and selective translation** — the question is embedded as asked; Indic questions are also translated to English so retrieval can match English source material.
2. **Hybrid retrieval** — vector search and keyword search run on both queries, plus focused keyword searches for entity terms the question names.
3. **Fusion and ranking** — Reciprocal Rank Fusion combines result lists; official sources rank above approved and third-party material; freshness is only a tie-break.
4. **Coverage-aware evidence selection** — candidates must clear relevance thresholds before they are used.
5. **Abstention** — if evidence is insufficient, the backend returns a localized "I could not find sufficient information" answer instead of guessing, and marks `provider_used: false`.
6. **Grounded generation** — `sarvam-105b` receives a strict system prompt and must answer only from the supplied evidence.
7. **Backend-built citations** — every citation carries source title, URL, heading, document and version IDs, version number, timestamps and a snippet.
8. **Related documents** — the response also surfaces related indexed documents for further reading.

---

## Screenshots

> [!NOTE]
> **No product screenshots are committed to this repository yet.** The hero image above is the real Open Graph social preview (`frontend/public/og-image.png`). The placeholders below are intentionally empty — nothing is invented.

| Screenshot | What it should show | Why it helps |
|---|---|---|
| **Ask — answer with citations** | A grounded answer with inline `[E1]` markers and the Sources panel expanded | Shows the core product and citation UX |
| **Ask — Listen control** | The audio control with progress, elapsed time and speed options | Shows the TTS feature |
| **Ask — voice input** | Recording state and transcript review | Shows speech-to-text |
| **What's New** | Timeline with category filters and status badges | Shows ecosystem tracking |
| **Models / APIs** | Model cards and API docs with code examples | Shows discovery surfaces |
| **Changes** | Version diff with added/removed headings and excerpts | Shows change tracking |
| **Mobile view** | Ask page on a narrow viewport | Shows responsive design |
| **Light theme** | Any page in the daylight theme | Shows the theme system |

If you add screenshots, put them under `docs/screenshots/` (or `frontend/public/screenshots/`) and reference them here with relative paths.

---

## Local development

### Prerequisites

- **Python 3.12+** (the deployment pins 3.12 via `backend/.python-version`)
- **Node.js 20+** with npm
- **PostgreSQL 16+ with pgvector** for production-like runs; SQLite is the default for local development and tests
- A **Sarvam AI API key** for live chat, embeddings, translation, speech-to-text and text-to-speech

### Clone the repository

```bash
git clone https://github.com/arpansinhaaaa/Sarvam-Log.git
cd Sarvam-Log
```

### Backend setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt   # runtime + SQLite + pytest; use requirements.txt for deployment
cp ../.env.example .env               # then edit .env; never commit it
alembic upgrade head                  # create the schema
uvicorn app.main:app --reload --port 8000
```

The API is now at `http://localhost:8000`, with interactive OpenAPI docs at `http://localhost:8000/docs`.

First run — seed the source registry and run one ingestion pass:

```bash
python -m app.ingestion.seed_registry
python -m app.ingestion.run_once
```

`SARVAM_API_KEY` is required for embeddings and answer generation. Without a key the API still starts, health and browse endpoints work, and chat returns an explicit "provider not configured" error rather than faking results.

### Frontend setup

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, proxies /api/ to http://localhost:8000
```

### Using Neon PostgreSQL

1. Create a Neon project in a region close to you (the deployment notes use Ohio, `aws-us-east-2`).
2. Enable the `pgvector` extension if it is not already available.
3. Copy the **direct** (non-pooler) connection string into `DATABASE_URL` in `backend/.env`. Plain `postgresql://` URLs are converted to the asyncpg driver automatically, and `sslmode=require` is applied automatically for `neon.tech` hosts.
4. Run `alembic upgrade head`, then `python -m app.ingestion.seed_registry` and `python -m app.ingestion.run_once`.

### Environment configuration

Copy `.env.example` to `backend/.env` and fill in real values. Never commit a populated `.env` file. See [Environment variables](#environment-variables) for the full list.

### Tests and builds

```bash
# Backend — unit and integration tests (Sarvam providers are mocked)
cd backend
source .venv/bin/activate
pytest

# Frontend — typecheck, tests and production build
cd frontend
npm run typecheck
npm run test
npm run build
```

### Run the evaluation benchmark

With the backend running and the virtualenv active:

```bash
python eval/run_eval.py --base-url http://localhost:8000
python eval/run_eval.py --base-url http://localhost:8000 --language hi-IN
```

The runner paces requests to respect the chat rate limit and writes results to `eval/results/`. Run it only after an ingestion pass has populated the knowledge base.

---

## Environment variables

The full reference lives in [`.env.example`](.env.example). The most important variables:

| Variable | Required | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | Yes for live AI | Sarvam AI key. Server-side only; never exposed to the frontend |
| `DATABASE_URL` | Yes in production | PostgreSQL + pgvector connection string (Neon direct URL); defaults to SQLite locally |
| `ADMIN_API_TOKEN` | Yes for admin routes | Protects `/api/admin/*`; generate with `python -c "import secrets; print(secrets.token_urlsafe(32))"` |
| `FRONTEND_URL` | Yes in production | Comma-separated allowed CORS origins |
| `ENVIRONMENT` | Recommended | `development` or `production` |
| `SARVAM_CHAT_MODEL` | No | Chat model (default `sarvam-105b`) |
| `SARVAM_EMBEDDING_MODEL` | No | Embedding model (default `embeddinggemma-2`) |
| `SARVAM_TRANSLATION_MODEL` | No | Translation model (default `sarvam-translate:v1`) |
| `SARVAM_SPEECH_MODEL` | No | Speech-to-text model (default `saaras:v4`) |
| `SARVAM_TTS_MODEL` | No | Text-to-speech model (default `bulbul:v4-flash`) |
| `SARVAM_TTS_SPEAKER` | No | Optional speaker override; empty uses the model default |
| `SARVAM_TTS_SAMPLE_RATE` | No | TTS sample rate in Hz (default `22050`) |
| `SARVAM_MAX_RETRIES` | No | Provider retry count (default `2`) |
| `CHAT_TIMEOUT_SECONDS` | No | Overall chat deadline (default `240`) |
| `TRANSCRIBE_MAX_BYTES` | No | Maximum audio upload size (default `4194304`, 4 MB) |
| `SCHEDULER_ENABLED` | No | Optional in-process scheduler (default `false`; GitHub Actions is the default trigger) |
| `SCHEDULER_INTERVAL_MINUTES` | No | Scheduler interval when enabled (default `30`) |
| `GITHUB_TOKEN` | No | Raises the GitHub API rate limit during ingestion |
| `ALERT_WEBHOOK_URL` | No | Webhook POSTed when an ingestion run finishes with errors or fails |
| `REDIS_URL` | No | Optional Redis URL for a shared rate-limit window across workers |
| `INGESTION_*` | No | Ingestion tuning: pages per run, concurrency, delay, timeout, content size, retries, LLM summaries |
| `RETRIEVAL_*` | No | Retrieval tuning: top-k, evidence limit, minimum cosine similarity |
| `*_RATE_LIMIT_PER_MINUTE` | No | Per-IP limits for chat, feedback, transcribe and TTS |

Frontend build-time variables:

| Variable | Default | Purpose |
|---|---|---|
| `VITE_SITE_URL` | `https://sarvamlog.mrsinhaaaa.in` | Canonical, Open Graph, Twitter, JSON-LD, `robots.txt` and `sitemap.xml` origin |
| `VITE_API_BASE_URL` | `/api` | Backend base URL for a split deployment; must include `/api` |

---

## API reference

All public routes are mounted under `/api`. Interactive OpenAPI documentation is available at `/docs` when the backend is running.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Database connectivity, environment, last successful sync and ingestion job counts |
| `POST` | `/api/chat` | Public, rate-limited | Grounded question answering with citations and related documents |
| `POST` | `/api/transcribe` | Public, rate-limited | Speech-to-text for voice questions (multipart audio upload) |
| `POST` | `/api/tts` | Public, rate-limited | Text-to-speech returning streamed `audio/wav` |
| `POST` | `/api/feedback` | Public, rate-limited | Helpful / not helpful / issue report for an answer |
| `GET` | `/api/models` | Public | Paginated model catalogue derived from indexed docs |
| `GET` | `/api/apis` | Public | Paginated API documentation and examples |
| `GET` | `/api/updates` | Public | Paginated What's New timeline |
| `GET` | `/api/updates/{id}` | Public | Single update detail |
| `GET` | `/api/sources` | Public | Paginated source registry |
| `GET` | `/api/sources/{id}` | Public | Source detail |
| `GET` | `/api/changes` | Public | Paginated detected document changes |
| `GET` | `/api/changes/{id}` | Public | Change detail with version diff |
| `POST` | `/api/admin/sync` | Admin token | Trigger an ingestion run |
| `GET` | `/api/admin/sync/status` | Admin token | Ingestion status |

Error responses use a consistent shape — `{"error": {"code": "...", "message": "..."}, "request_id": "..."}` — with a machine-readable code and a human-readable message. Rate-limited responses return `429` with `Retry-After`.

---

## Project structure

```text
├── frontend/                     React + TypeScript + Vite + Tailwind web app
│   ├── public/                   og-image, favicon, robots.txt, sitemap.xml, fonts, flag
│   └── src/
│       ├── components/           Reusable UI: AnswerText, CitationCard, ListenControl,
│       │                         VoiceInput, Markdown, Pagination, Seo, ThemeToggle, ...
│       ├── layouts/              App shell, navigation, footer, mobile drawer
│       ├── pages/                Ask, Updates, Models, APIs, Changes, Sources, About, Terms
│       ├── hooks/                Debounced value, localStorage, paged list
│       ├── services/             API client, list cache, prefetch
│       ├── types/                Shared TypeScript types
│       ├── utils/                Formatting helpers
│       └── styles/               Design tokens (Tailwind v4 CSS-first)
├── backend/
│   ├── app/
│   │   ├── api/routes/           FastAPI route handlers (thin)
│   │   ├── core/                 Config, logging, security, rate limiting, cache, alerts
│   │   ├── schemas/              Pydantic request/response models
│   │   ├── services/             Sarvam client, RAG, retrieval, ranking, citations,
│   │   │                         embeddings, translation, TTS
│   │   ├── ingestion/            Registry, discovery, fetcher, extractors, chunking,
│   │   │                         versioning, indexer, pipeline, scheduler
│   │   ├── db/                   SQLAlchemy models, session, repositories
│   │   └── main.py               App factory and wiring
│   ├── alembic/                  Versioned database migrations
│   ├── tests/                    Pytest suite (providers mocked)
│   ├── requirements.txt          Runtime dependencies
│   └── requirements-dev.txt      Runtime + SQLite + pytest
├── eval/                         120-question multilingual benchmark and runner
├── .github/workflows/            Scheduled ingestion workflow
├── .env.example                  Environment variable reference (no real secrets)
├── vercel.json                   Vercel Services configuration
├── NEXT.md                       Active work queue
└── README.md
```

---

## Deployment overview

Sarvam Log is live at **[sarvamlog.mrsinhaaaa.in](https://sarvamlog.mrsinhaaaa.in/)** and is configured to run as a single **Vercel Services** project with two services:

- **`frontend`** — Vite static build at `/`, with SPA fallback for client-side routes.
- **`backend`** — FastAPI at `/api/*`, with `maxDuration: 300` and a small PostgreSQL connection pool.

Supporting infrastructure:

- **Neon PostgreSQL with pgvector** as the external database (direct connection URL, `pool_pre_ping=True`).
- **GitHub Actions** running scheduled ingestion every six hours and on manual dispatch, directly against Neon — no dependency on the deployed API for ingestion.
- **Vercel region `cle1`** (us-east-2, Cleveland), chosen to sit close to a Neon Ohio database.

Deployment notes:

- The live site is `https://sarvamlog.mrsinhaaaa.in/`. The code default origin is `https://sarvamlog.mrsinhaaaa.in`; set `VITE_SITE_URL` only if you deploy to a different origin so canonical, Open Graph, `robots.txt` and `sitemap.xml` URLs point to it.
- The Vercel Hobby plan is intended for personal, non-commercial use and has limits (300s function duration, 2 GB / 1 vCPU, 1 hour runtime logs, single region). It is not a commercial hosting plan.
- Rate limiting is in-process per instance unless `REDIS_URL` is configured, so limits are not globally shared across instances.
- `POST /api/admin/sync` is unreliable for long background work on serverless functions; use the GitHub Actions workflow for scheduled ingestion and `/api/admin/sync/status` for monitoring.
- `GET /api/health` returns HTTP 200 with `database: "down"` when the database is unreachable; monitor the JSON field.

---

## Security and privacy

- **Server-side credentials** — the Sarvam API key lives only in backend environment variables. The frontend never talks to Sarvam APIs directly.
- **Admin protection** — `/api/admin/*` requires `ADMIN_API_TOKEN`, compared in constant time.
- **CORS** — restricted to the origins configured in `FRONTEND_URL`.
- **Rate limiting** — per-IP limits on chat, feedback, transcription and TTS, with `Retry-After` on `429`.
- **Ingestion safety** — robots.txt compliance, domain allowlist, SSRF protection, redirect validation, request size caps and polite delays.
- **Audio privacy** — voice clips are forwarded to Sarvam for transcription and are not written to disk or stored in the database. Text-to-speech audio is generated on demand and sent with `Cache-Control: no-store`.
- **No accounts** — feedback is submitted without creating a user account.
- **Request tracing** — every response carries an `X-Request-ID` header, and logs are structured JSON.

---

## Evaluation

The repository includes a **120-question multilingual benchmark** — 20 questions per language, 17 answerable and 3 unanswerable per language — in [`eval/benchmark_questions.json`](eval/benchmark_questions.json), with a runner at [`eval/run_eval.py`](eval/run_eval.py).

The runner checks structural facts automatically: retrieved evidence, citations present, citations resolving to real URLs, keyword coverage, language respected, abstention on unanswerable questions, and per-question latency. Answer quality, citation correctness and language fluency require manual review. No quality scores are claimed here; see the runner output and `eval/results/` for recorded runs.

---

## Roadmap

The active work queue lives in [`NEXT.md`](NEXT.md). Current themes:

- **Live verification** — run the evaluation benchmark against a deployed backend, verify the PostgreSQL/pgvector SQL path against live Neon, and measure health and list endpoint latency.
- **Production checks** — confirm production environment variables and verify TTS streaming, transcription, chat latency and mobile layout on the live site.
- **Nice to have** — manual review of the 120 benchmark answers, an architecture write-up, an evaluation report, a blog post and a demo video.

Deliberately deferred: portfolio integration and sitemap submission to Google Search Console.

---

## Contributing

Contributions are welcome — bug reports, documentation fixes, tests, accessibility improvements and focused features.

1. **Open an issue first** for bugs or feature ideas so the approach can be discussed before code is written.
2. **Fork the repository** and create a branch from `master`.
3. **Keep changes focused** and follow the existing patterns in `frontend/src` and `backend/app`.
4. **Add or update tests** for behaviour changes.
5. **Run the checks** before opening a pull request:

   ```bash
   (cd backend && pytest)
   (cd frontend && npm run typecheck && npm run test && npm run build)
   ```

6. **Open a pull request** describing what changed, why, and how it was verified.

Please do not include real API keys, database URLs or other secrets in issues, commits or pull requests.

---

## Licence

Sarvam Log is released under the [MIT License](LICENSE).

> MIT License
>
> Copyright (c) 2026 [Arpan Sinha](https://mrsinhaaaa.in)

You are free to use, copy, modify, merge, publish, distribute, sublicense and sell copies of the software, provided the copyright notice and permission notice are included in all copies or substantial portions of the software. The software is provided "as is", without warranty of any kind.

Sarvam Log is an independent community project. "Sarvam", Sarvam product names and model names belong to Sarvam AI. All indexed content remains the property of its original publishers and is surfaced here only as publicly available reference material with citations.

---

## Acknowledgements

- **Sarvam AI** for the models and APIs that power chat, embeddings, translation, speech-to-text and text-to-speech, and for publishing documentation that makes a project like this possible.
- **The open-source ecosystem** behind React, Vite, Tailwind CSS, FastAPI, SQLAlchemy, pgvector, trafilatura, PyMuPDF and the many libraries this project depends on.
- **Everyone who reports a bug, suggests an improvement or asks a good question** — that is what keeps a developer tool useful.

<div align="center">

**Building in India. Building for India. Building with Indians.**

If Sarvam Log helps you understand the Sarvam AI ecosystem, consider starring the repository and contributing back.

</div>
