# Next up

The work queue for Sarvam Log. Work top to bottom, tick items off as you go.
Updated 2026-12-31, after the kivi design system, latency, eval-quality and
ingestion-status batch.

## 1. Ship the rename and deploy (owner)

- Restart the backend so the renamed API title, the "You are Sarvam Log"
  system prompt and the `SarvamLogBot/0.1` User-Agent actually take effect.
- Frontend: `npm run build` in `frontend/`, deploy via Vercel Services. The
  live origin is `https://sarvamlog.mrsinhaaaa.in/`.
- The site URL is configurable with `VITE_SITE_URL`; the code default is
  `https://sarvamlog.mrsinhaaaa.in` in `frontend/vite.config.ts` and
  `frontend/src/components/Seo.tsx`, and `frontend/public/robots.txt` +
  `frontend/public/sitemap.xml` use the same origin.

## 2. Live verification (owner, needs network + SARVAM_API_KEY)

- Re-run `eval/run_eval.py` against the running backend and archive the
  results. The 2026-12-23 run had 9 structural failures (5 auth keyword
  coverage, 4 abstention). The backend now takes a clean abstention path on
  model refusals and records `translation_error`, and the eval runner's
  abstention hints are broader. Confirm the live translation path works
  (`query_translated` was False for all 120 questions in that run).
- Verify the PostgreSQL/pgvector SQL path against live Neon (the SQLite
  fallback and the compiled PostgreSQL SQL are tested; live Neon is not).
- Measure `/api/health` and list endpoints against Neon. The browse queries
  were reduced to one round trip each and a 30s in-process cache was added;
  if Neon round trips still dominate, consider a closer region or a
  connection pooler.

## 3. Parked (deliberately deferred earlier)

- Portfolio integration.
- Sitemap submission to Google Search Console (`/sitemap.xml` exists and is
  referenced from `robots.txt`).

## 4. Nice to have

- Manual review of the 120 benchmark answers (docs/EVALUATION.md).
- Technical architecture diagram, evaluation report, blog post, demo video
  (PRD deliverables 10, 11, 13, 14).

## Reference state at time of writing

- Tests: frontend 45/45 (`npm run test` in `frontend/`),
  backend 195/195 (`pytest tests/unit tests/integration` in `backend/`).
- Database: alembic at `0002_search_text` (head).
- Frontend build: main chunk ~401 kB (markdown split into its own 173 kB
  chunk); no chunk-size warning.
- Design system: kivi (heykivi.ai) dark-first + light "daylight" theme,
  Fraunces + Switzer + JetBrains Mono, centered top-nav, aurora + dot grid +
  original dithered artwork, cream paper cards, Windows 95 Notepad and
  pastel marker highlights retained.
- Production origin: https://sarvamlog.mrsinhaaaa.in/
