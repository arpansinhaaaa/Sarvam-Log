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

[![RSS](https://img.shields.io/badge/RSS-What%27s_New-FFA500?logo=rss&logoColor=white)](https://sarvamlog.mrsinhaaaa.in/api/rss.xml)
[![RSS](https://img.shields.io/badge/RSS-Changes-FF8C00?logo=rss&logoColor=white)](https://sarvamlog.mrsinhaaaa.in/api/rss/changes.xml)
[![Case Study](https://img.shields.io/badge/Case_Study-Read_the_build_story-8B5CF6)](https://sarvamlog.mrsinhaaaa.in/case-study)
[![Weekly Digest](https://img.shields.io/badge/Weekly_Digest-Top_changes-0EA5E9)](https://sarvamlog.mrsinhaaaa.in/digest)
[![Tests](https://img.shields.io/badge/Tests-284_backend_115_frontend-2EA44F)](https://github.com/arpansinhaaaa/Sarvam-Log)
[![Migrations](https://img.shields.io/badge/Alembic-0003_shared__answers-6BA539)](backend/alembic/versions)

[**Live site**](https://sarvamlog.mrsinhaaaa.in/) · [**Repository**](https://github.com/arpansinhaaaa/Sarvam-Log) · [**Case study**](https://sarvamlog.mrsinhaaaa.in/case-study) · [**Weekly digest**](https://sarvamlog.mrsinhaaaa.in/digest) · [**RSS**](https://sarvamlog.mrsinhaaaa.in/api/rss.xml) · [**Contributing**](#contributing)

</div>

> [!IMPORTANT]
> **Sarvam Log is an independent, community-built project created by [Arpan Sinha](https://mrsinhaaaa.in). It is not an official Sarvam AI product and is not endorsed by or affiliated with Sarvam AI.** It works exclusively with publicly available Sarvam information and always links back to the original sources.

---

## Why Sarvam Log

Sarvam AI ships fast. New models, new endpoints, new pricing, new changelog entries, new releases. That information lives across the Sarvam website, the blog, the API documentation, the API reference, the changelog, pricing and legal pages, and the public GitHub organisation. For a developer trying to answer a concrete question, that is a lot of tabs.

Sarvam Log is a single place to explore that ecosystem:

- **Discover** what models and APIs exist, what they do, and what changed.
- **Understand** capabilities through answers grounded in retrieved source material, not model memory.
- **Verify** every claim through citations that link to the exact document and version.
- **Ask in your language** — English, Hindi, Bengali, Tamil, Punjabi or Marathi — by typing or by voice.
- **Stay current** as the knowledge base re-indexes public sources and records what changed between versions.
- **Share** answers, weekly digests, model comparisons and filtered RSS feeds with plain links.

It is built as an open, inspectable system: a FastAPI backend, a React frontend, a versioned PostgreSQL + pgvector knowledge base, and a scheduled ingestion pipeline that runs in the open on GitHub Actions.

---

## What you can do

### Core experience

<table>
<tr>
<td width="50%" valign="top">

### 💬 Ask

Ask a developer question in natural language and get an answer grounded in retrieved evidence. Grounded answers carry inline `[E1]`, `[E2]` markers that map to real citations, and the backend refuses to guess when the indexed sources do not contain enough information.

- First viewport: three paths (**Ask with citations**, **Track changes**, **Compare models**), a live stats strip with the last sync time, and one row of demo question chips
- Sticky answer actions: **Share answer**, **Copy link**, **New conversation**
- Session history kept in your browser (last 8 questions)
- Collapsible **Sources (N)** panel with titles, sections, snippets, versions and timestamps
- Related documents for further reading (title match or two body terms; generic and legal pages skipped)
- Confidence badge with a plain-language reason at the top of the answer
- Follow-up question chips built only from cited section headings and the entity you asked about
- **Share answer** — stores the answer anonymously and copies a `/?a=<id>` link; shared views are labelled and keep the follow-up composer
- Helpful / Not helpful / Report an issue feedback

</td>
<td width="50%" valign="top">

### 🎙️ Voice input

Record a short clip (up to 30 seconds) and review the transcript before asking. Audio is sent to Sarvam's speech-to-text model, transcribed, and never stored by Sarvam Log.

- Browser `MediaRecorder` capture with permission and device error handling
- Automatic language detection
- Clear privacy note next to the control

### 🔊 Listen to answers

Hear any answer read aloud with Sarvam text-to-speech, streamed as binary WAV.

- Play, pause and stop
- Progress bar, elapsed and total time
- Playback speed: 1x, 1.25x, 1.5x, 2x
- No autoplay; audio is reused for the current answer

</td>
</tr>
</table>

### Discovery and tracking

<table>
<tr>
<td width="50%" valign="top">

### 🆕 What's New

Follow updates across the ecosystem in a timeline grouped by publication date, with a detected-date fallback.

- Search and category filters: blog, documentation, API reference, model docs, pricing, legal, GitHub, GitHub releases, changelog, website
- Status badges: newly indexed, updated, release
- Source attribution, detection and publication timestamps, original links
- **RSS feed** for the current category filter (`/api/rss.xml?category=...`)

</td>
<td width="50%" valign="top">

### 🧠 Models

Browse the public Sarvam model catalogue derived from indexed documentation.

- Search by name or capability
- Model ID, category, description
- Documented sections, capabilities and languages
- Modality, language, context-window and sort filters
- Indexed and last-changed timestamps, link to original docs
- One-click **Compare models**

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔌 APIs

Explore API documentation and integration guides extracted from the indexed sources.

- Search across API docs
- Endpoints and collapsible code examples with copy buttons
- Product and HTTP-method filters
- Indexed timestamp and link to the original documentation
- Links to **Examples** and the **Playground**

</td>
<td width="50%" valign="top">

### 🔍 Changes

See what actually changed between stored versions of a document.

- Version-to-version comparison (`vN` → `vN+1`)
- Added and removed headings, added and removed line counts
- Expandable old/new excerpts and diff lines
- Category and source filters
- **RSS feed** for the current filter (`/api/rss/changes.xml`)

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 📚 Sources

Inspect the source registry that feeds the knowledge base.

- Category, reliability, active status and check interval
- Last checked and last successful sync timestamps
- Document count and external links
- Index health summary: stale sources, failed sources and last ingestion job

</td>
<td width="50%" valign="top">

### 📖 Case study

Read the Sarvam Log build story: the problem, architecture, ingestion pipeline, citation design, the fixes that mattered, and live metrics pulled from the running index.

- Live counts from `/api/stats`
- Links to the repository and the author
- No hand-entered numbers

</td>
</tr>
</table>

### Developer tools

<table>
<tr>
<td width="50%" valign="top">

### 📰 Weekly digest

The top changes for any ISO week, ranked by category importance and recency.

- Previous / next / this-week controls
- New and changed counts, category breakdown, top sources
- Shareable `?week=YYYY-Www` link with copy button

</td>
<td width="50%" valign="top">

### 🧭 Deprecation guides

Migration guides extracted from indexed documentation and changelogs.

- Deprecated model or API
- Shutdown date and replacement when documented
- Code changes with copy buttons
- Source link and last verified timestamp
- Honest empty state when no notices exist

</td>
</tr>
<tr>
<td width="50%" valign="top">

### ⚖️ Model comparison

Compare 2 to 3 models side by side.

- Modality, context window and documented languages
- Pricing and rate-limit lines from indexed pages
- Status (active / deprecated / unknown)
- Shareable `?models=a,b,c` link
- "Not documented" instead of invented values

</td>
<td width="50%" valign="top">

### 💰 Pricing & rate limits

Source-linked pricing and rate-limit dashboard.

- Exact lines quoted from indexed pricing and documentation pages
- Source link and last verified timestamp
- Filter by price or rate limit
- Clear note to confirm on the official page

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🚦 Error code lookup

What 401, 403 and 429 mean and how to fix them.

- Cause, fix and retryable flag
- Python and JavaScript retry code with copy buttons
- Snippets from indexed documentation mentioning the code
- Shareable `?code=429` link

</td>
<td width="50%" valign="top">

### 🧪 API playground

Try Sarvam AI chat, translation and text-to-speech with your own API key.

- Key stays in browser `sessionStorage` only
- Requests go directly to `api.sarvam.ai`
- JSON request editor and response viewer
- Audio playback for text-to-speech responses
- Sarvam Log never stores or logs the key

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🍳 Cookbook & examples

Search code examples extracted from indexed API docs and guides.

- Filter by language (Python, JavaScript, Bash) and product
- Copy buttons on every example
- Source link and indexed timestamp
- Honest empty state

</td>
<td width="50%" valign="top">

### 📊 Feedback analytics

Admin-only view of answer feedback.

- Total responses, helpful rate and type breakdown
- Daily breakdown table
- Recent issues with question and message
- Protected by the admin token, kept in the browser tab only

</td>
</tr>
</table>

> [!TIP]
> Also built in: **six languages** (English, Hindi, Bengali, Tamil, Punjabi, Marathi), **dark and light themes**, **responsive layout** with table-to-card fallbacks, **accessibility** (skip link, keyboard controls, ARIA, focus styles), **SEO** (canonical URLs, Open Graph, Twitter cards, JSON-LD, `robots.txt`, `sitemap.xml`), and a **freshness indicator** in the footer from `/api/health`.

> [!NOTE]
> **Not implemented yet:** user accounts, saved question lists and a public write API. See [Roadmap](#roadmap).

---

## Product tour

| Route | Page | What it shows |
|---|---|---|
| `/` | **Ask** | Question composer, language pills, voice input, first-viewport paths, live stats strip, demo question chips, grounded answer with sticky actions, Listen control, citations, related documents, confidence badge, follow-up chips, share link, feedback |
| `/updates` | **What's New** | Timeline of new, updated and released documents, category filters, RSS link |
| `/models` | **Models** | Model catalogue with modality, language, context and sort filters |
| `/apis` | **APIs** | API documentation, endpoints, collapsible code examples, product and method filters |
| `/changes` | **Changes** | Detected changes between document versions with diff excerpts |
| `/sources` | **Sources** | Source registry, sync status and index health summary |
| `/case-study` | **Case study** | Build story with live metrics |
| `/digest` | **Weekly digest** | Top changes for an ISO week with a shareable link |
| `/deprecations` | **Deprecation guides** | Deprecated models and APIs with shutdown dates and replacements |
| `/compare` | **Model comparison** | Side-by-side comparison of 2 to 3 models |
| `/pricing` | **Pricing & rate limits** | Source-linked pricing and rate-limit lines |
| `/errors` | **Error code lookup** | 401, 403 and 429 cause, fix and retry code |
| `/playground` | **API playground** | Bring-your-own-key request playground |
| `/examples` | **Cookbook & examples** | Searchable code examples with language and product filters |
| `/admin/feedback` | **Feedback analytics** | Admin-only feedback summary (noindex) |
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

### Visual system

- **Cream Notepad is intentional.** The Windows 95 Notepad composer on the Ask page is a deliberate signature element and stays light in both themes, as do the cream `.paper` answer and citation cards.
- **Search bars and dropdowns are borderless.** Search inputs are pill-shaped (`rounded-full`), dropdowns use a CSS chevron with right padding so the arrow never sits against the edge, and both use a field fill close to the page background with a soft focus ring instead of a border.
- **One card and control pattern.** Cards use `rounded-xl border border-line bg-surface p-5 shadow-soft`, actions use `btn-primary` / `btn-secondary`, and status labels use the shared `Badge` tones.
- **Capitalisation rule.** Navigation links and section headings are lowercase; card titles and proper names keep Title Case. This is the design system, not an inconsistency: apply `lowercase` to nav links and section headings, and leave card titles as written.
- **Spacing.** Labels and metadata keep explicit spaces between words (for example `© 2027 Sarvam Log`, `high confidence`); never rely on CSS letter-spacing to separate words.
- **Accessibility.** Visible amber focus rings, `aria-pressed` kept in sync with visual pill state, polite live regions for copy and result feedback, 44px touch targets on coarse pointers, and reduced-motion support for CSS and Motion animations.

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
        INS["Insights<br/>RSS · digest · deprecations · pricing · errors · examples · compare · stats"]
    end

    subgraph Frontend["React frontend"]
        UI["Ask · What's New · Models · APIs · Changes · Sources · Digest · Compare · Pricing · Errors · Playground · Examples · Case study"]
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
    DB --> INS
    INS -->|RSS, digest, guides| UI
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
8. **Confidence and follow-ups** — the response carries a deterministic confidence level and reason, plus follow-up prompts built only from the answer's cited section headings and the entity the question names.
9. **Related documents** — the response also surfaces related indexed documents for further reading; a candidate needs a title match or at least two distinct body terms, and generic hub or legal pages are skipped.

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
alembic upgrade head                  # create the schema (head: 0003_shared_answers)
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

Current suite: **284 backend tests** and **115 frontend tests**.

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
| `SITE_URL` | Recommended | Public site origin used in RSS channel links and shared answer links (default `https://sarvamlog.mrsinhaaaa.in`) |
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
| `*_RATE_LIMIT_PER_MINUTE` | No | Per-IP limits for chat, feedback, answers, transcribe and TTS |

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
| `GET` | `/api/health` | Public | Database connectivity, environment, last successful sync, ingestion job counts, index health and last job |
| `POST` | `/api/chat` | Public, rate-limited | Grounded question answering with citations, related documents, confidence and follow-ups |
| `POST` | `/api/transcribe` | Public, rate-limited | Speech-to-text for voice questions (multipart audio upload) |
| `POST` | `/api/tts` | Public, rate-limited | Text-to-speech returning streamed `audio/wav` |
| `POST` | `/api/feedback` | Public, rate-limited | Helpful / not helpful / issue report for an answer |
| `POST` | `/api/answers` | Public, rate-limited | Store an Ask answer anonymously and return a share path |
| `GET` | `/api/answers/{id}` | Public | Retrieve a stored shared answer |
| `GET` | `/api/models` | Public | Paginated model catalogue derived from indexed docs |
| `GET` | `/api/models/compare` | Public | Compare 2 to 3 models (`?ids=a,b,c`) |
| `GET` | `/api/apis` | Public | Paginated API documentation and examples |
| `GET` | `/api/updates` | Public | Paginated What's New timeline |
| `GET` | `/api/updates/{id}` | Public | Single update detail |
| `GET` | `/api/sources` | Public | Paginated source registry with index health summary |
| `GET` | `/api/sources/{id}` | Public | Source detail |
| `GET` | `/api/changes` | Public | Paginated detected document changes |
| `GET` | `/api/changes/{id}` | Public | Change detail with version diff |
| `GET` | `/api/rss.xml` | Public | RSS 2.0 feed for What's New (`?category=...`) |
| `GET` | `/api/rss/changes.xml` | Public | RSS 2.0 feed for Changes (`?category=...&source=...`) |
| `GET` | `/api/digest` | Public | Weekly digest for an ISO week (`?week=YYYY-Www`) |
| `GET` | `/api/deprecations` | Public | Deprecation and migration guides extracted from indexed docs |
| `GET` | `/api/pricing` | Public | Source-linked pricing and rate-limit entries (`?kind=price\|rate_limit`) |
| `GET` | `/api/error-codes` | Public | Error code lookup for 401, 403 and 429 |
| `GET` | `/api/error-codes/{code}` | Public | Single error code detail |
| `GET` | `/api/examples` | Public | Cookbook and code example search (`?language=...&product=...`) |
| `GET` | `/api/stats` | Public | Live index statistics for the case study metrics |
| `POST` | `/api/admin/sync` | Admin token | Trigger an ingestion run |
| `GET` | `/api/admin/sync/status` | Admin token | Ingestion status |
| `GET` | `/api/admin/feedback/analytics` | Admin token | Answer feedback analytics |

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
│       ├── pages/                Ask, Updates, Models, APIs, Changes, Sources, Case study,
│       │                         Digest, Deprecations, Compare, Pricing, Errors, Playground,
│       │                         Examples, Admin feedback, About, Terms
│       ├── hooks/                Debounced value, localStorage, paged list
│       ├── services/             API client, list cache, prefetch
│       ├── types/                Shared TypeScript types
│       ├── utils/                Formatting and ISO week helpers
│       └── styles/               Design tokens (Tailwind v4 CSS-first)
├── backend/
│   ├── app/
│   │   ├── api/routes/           FastAPI route handlers (thin)
│   │   ├── core/                 Config, logging, security, rate limiting, cache, alerts
│   │   ├── schemas/              Pydantic request/response models
│   │   ├── services/             Sarvam client, RAG, retrieval, ranking, citations,
│   │   │                         embeddings, translation, TTS, insight extractors
│   │   ├── ingestion/            Registry, discovery, fetcher, extractors, chunking,
│   │   │                         versioning, indexer, pipeline, scheduler, backfill
│   │   ├── db/                   SQLAlchemy models, session, repositories
│   │   └── main.py               App factory and wiring
│   ├── alembic/                  Versioned database migrations (head: 0003_shared_answers)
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
- Run `alembic upgrade head` against Neon after pulling schema changes (current head: `0003_shared_answers`).
- The Vercel Hobby plan is intended for personal, non-commercial use and has limits (300s function duration, 2 GB / 1 vCPU, 1 hour runtime logs, single region). It is not a commercial hosting plan.
- Rate limiting is in-process per instance unless `REDIS_URL` is configured, so limits are not globally shared across instances.
- `POST /api/admin/sync` is unreliable for long background work on serverless functions; use the GitHub Actions workflow for scheduled ingestion and `/api/admin/sync/status` for monitoring.
- `GET /api/health` returns HTTP 200 with `database: "down"` when the database is unreachable; monitor the JSON field.

---

## Security and privacy

- **Server-side credentials** — the Sarvam API key lives only in backend environment variables. The frontend never talks to Sarvam APIs directly, except in the Playground where the user's own key stays in their browser tab.
- **Playground key handling** — the key is kept in browser `sessionStorage` only, sent directly to `api.sarvam.ai`, and never stored or logged by Sarvam Log.
- **Shared answers** — stored anonymously with a random id; no user id and no IP address are saved.
- **Admin protection** — `/api/admin/*` requires `ADMIN_API_TOKEN`, compared in constant time.
- **CORS** — restricted to the origins configured in `FRONTEND_URL`.
- **Rate limiting** — per-IP limits on chat, feedback, answers, transcription and TTS, with `Retry-After` on `429`.
- **Ingestion safety** — robots.txt compliance, domain allowlist, SSRF protection, redirect validation, request size caps and polite delays.
- **Audio privacy** — voice clips are forwarded to Sarvam for transcription and are not written to disk or stored in the database. Text-to-speech audio is generated on demand and sent with `Cache-Control: no-store`.
- **No accounts** — feedback and shared answers are submitted without creating a user account.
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

[![Live](https://img.shields.io/badge/Live-sarvamlog.mrsinhaaaa.in-2EA44F)](https://sarvamlog.mrsinhaaaa.in/)
[![Portfolio](https://img.shields.io/badge/Arpan_Sinha-mrsinhaaaa.in-8B5CF6)](https://mrsinhaaaa.in)
[![RSS](https://img.shields.io/badge/RSS-What%27s_New-FFA500?logo=rss&logoColor=white)](https://sarvamlog.mrsinhaaaa.in/api/rss.xml)

</div>
