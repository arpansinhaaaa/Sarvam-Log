# Next up

The work queue for Sarvam Log. Work top to bottom, tick items off as you go.
Written 2026-12-24, after the UI/UX + SEO batch and the Sarvam Log rename.

## 1. Backend per-request latency (highest impact)

Every API call pays a flat ~2s before any real work. This is the single
biggest UX problem left: pages sit on skeletons for seconds.

- Measured 2026-12-24: `/api/health` 2.0s; list endpoints 1.6-5.8s
  (sources 1.9s, models 3.6s, changes 2.4s, updates 5.8s, apis 3.6s).
- `per_page=1` takes 1.6s vs 3.7s at `per_page=20`, so there is a flat
  ~1.5-2s per-request overhead plus a per-item cost (possible N+1).
- Alembic is confirmed at `0002_search_text` (head), so the browse indexes
  ARE applied — this is not the missing migration.
- Where to look first: per-request engine/pool handling (connection churn?),
  middleware that awaits something slow on every request, and per-row
  subqueries in the list repositories.
- Done when: `curl -w "%{time_total}s\n" http://localhost:8000/api/health`
  is in milliseconds, list endpoints drop under ~300ms, and the backend
  suite still passes 180/180.

## 2. Ship the rename (deployment)

- Restart the backend so the renamed API title, the "You are Sarvam Log"
  system prompt and the `SarvamLogBot/0.1` User-Agent actually take effect.
- Frontend: `npm run build` in `frontend/`, deploy `dist/` to Cloudflare
  Pages. The live origin is still `sarvam-intelligence.pages.dev` — that is
  intentional until you rename the Pages project.
- If you rename the Pages project later (e.g. `sarvam-log.pages.dev`),
  update in one pass: `SITE_URL` in `frontend/src/components/Seo.tsx`,
  canonical/og:url/JSON-LD `@id` in `frontend/index.html`, and
  `frontend/public/sitemap.xml` + `frontend/public/robots.txt`.

## 3. Parked (deliberately deferred earlier)

- Portfolio integration.
- Sitemap submission to Google Search Console (`/sitemap.xml` exists and is
  referenced from `robots.txt`).

## 4. Nice to have

- Bundle size: the chat view pulls in react-markdown plus the typography
  plugins and the build warns about the chunk size. Lazy-load the Ask
  page's markdown rendering to cut initial JS.
- `og:image`: none was added because no image asset exists (nothing was
  fabricated). Design one and add `og:image` + `twitter:image` to
  `frontend/index.html`.
- Run `eval/run_eval.py` (120-question multilingual benchmark) against the
  running backend to baseline answer quality, and keep the results in
  `eval/results/` for comparison after the latency work.

## Reference state at time of writing

- Tests: frontend 45/45 (`npm run test` in `frontend/`),
  backend 180/180 (`pytest tests/unit tests/integration` in `backend/`).
- Database: alembic at `0002_search_text` (head).
- Layout verified clean at 1920 / 1536 / 1440 / 1366 / 1280 / 1024 / 768 /
  390 / 360 px.
- Production origin: https://sarvam-intelligence.pages.dev
