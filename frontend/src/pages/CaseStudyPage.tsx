import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";
import { ErrorMessage } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { getStats } from "../services/api";
import type { StatsResponse } from "../types";

interface Metric {
  label: string;
  value: string;
}

function metricsFrom(stats: StatsResponse): Metric[] {
  const jobs = Object.values(stats.ingestion_job_counts ?? {}).reduce((sum, count) => sum + count, 0);
  return [
    { label: "Documents indexed", value: String(stats.documents_total) },
    { label: "Sources enabled", value: `${stats.sources_active} of ${stats.sources_total}` },
    { label: "Models documented", value: String(stats.models_total) },
    { label: "API pages documented", value: String(stats.apis_total) },
    { label: "Pricing entries", value: String(stats.pricing_total ?? 0) },
    { label: "Rate-limit entries", value: String(stats.rate_limit_total ?? 0) },
    { label: "Input limits", value: String(stats.limit_total ?? 0) },
    { label: "Code examples (deduplicated)", value: String(stats.examples_total ?? 0) },
    { label: "Updates in the feed", value: String(stats.updates_total) },
    { label: "Changes detected", value: String(stats.changes_total) },
    { label: "Ingestion jobs recorded", value: String(jobs) },
  ];
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink">{children}</div>
    </section>
  );
}

/** The build story of Sarvam Log, written by Arpan Sinha, with live metrics. */
export function CaseStudyPage() {
  useSeo({
    title: "One Question, Six Tabs: Why I Built Sarvam Log | Sarvam Log",
    description:
      "The Sarvam Log build story by Arpan Sinha: why scattered Sarvam AI documentation needed a cited answer, the decisions behind the experience, what broke, what 120 benchmark questions taught, and live metrics.",
    path: "/case-study",
  });

  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    getStats()
      .then((result) => {
        if (!cancelled) setStats(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err : new Error("Metrics could not be loaded."));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Case study"
        title="One Question, Six Tabs: Why I Built Sarvam Log"
        description="By Arpan Sinha | 1 January 2027"
      />

      <figure className="mb-10">
        <img
          src="/og-image.webp"
          alt="Sarvam Log, the developer intelligence and discovery platform for the Sarvam AI ecosystem"
          width={1200}
          height={630}
          className="w-full rounded-xl border border-line shadow-soft"
        />
        <figcaption className="mt-2 text-xs text-muted">
          Sarvam Log, the developer intelligence and discovery platform for the Sarvam AI ecosystem.
        </figcaption>
      </figure>

      <div className="space-y-10">
        <div className="space-y-3 text-[0.9375rem] leading-relaxed text-ink">
          <p>
            In the last week of December 2026 I was building BuildTrail, a DevRel attribution
            engine, for a hackathon final on 29 and 30 December. The demo needed a voiceover, so I
            was working with Sarvam&rsquo;s Bulbul voice API. I was testing other Sarvam APIs at
            the same time.
          </p>
          <p>Every question I had about those APIs turned into a row of tabs.</p>
        </div>

        <Section title="The problem was not a lack of documentation">
          <p>
            Sarvam AI publishes a lot. There is the documentation site, the API reference, the
            model pages, the blog, the changelog, the pricing page, the legal pages and a public
            GitHub organisation. All of it is public and all of it is useful.
          </p>
          <p>
            What I could not do was answer one question quickly and trust the answer. I would read
            something in the docs, then check the API reference and find a different parameter name
            or a different default. I would look for what was current and find a changelog entry I
            could not date. I would want to know whether a model was deprecated, what its limits
            were, whether the page I was reading was official or somebody&rsquo;s old write-up.
          </p>
          <p>
            The specific questions were small. What is the exact request shape. Which models
            support Bengali. Why is this call returning 429. What changed since last week. Getting
            one of those answered meant opening several pages, reading each one, and then deciding
            which one was current. That last part, deciding, was the expensive one.
          </p>
          <p>I was not short of documentation. I was short of a way to get one answer and check it.</p>
        </Section>

        <Section title="What I realised">
          <p>
            The missing piece was not more writing. It was a way to find, compare and verify what
            already exists.
          </p>
          <p>
            A developer needs three things from a documentation ecosystem: a fast path to a
            concrete answer, evidence that the answer came from somewhere real, and a way to see
            what changed since the last time they looked. I had none of those as a single thing.
          </p>
          <p>
            That is the gap Sarvam Log fills. It indexes the public Sarvam sources, keeps every
            version it reads, and answers questions with citations back to the exact indexed
            document. It is independent, it is not affiliated with Sarvam AI, and it says so on the
            site.
          </p>
        </Section>

        <Section title="From Sarvam Doc to Sarvam Log">
          <p>
            The first version in my head was small: a documentation assistant. Ask a question, get
            a cited answer from the docs. I called it Sarvam Doc.
          </p>
          <p>
            It widened because documentation turned out to be only part of the problem. A developer
            working with an API also needs to know what shipped this week, which models exist, what
            got deprecated, what pricing looks like, what an error code means, where the code
            examples are, and what changed since last Tuesday. A cited answer does not help with
            any of that.
          </p>
          <p>
            So Sarvam Doc became Sarvam Log, a discovery platform with Ask, What&rsquo;s New,
            Models, APIs, Changes, Sources, Compare, Pricing, Deprecations, Errors, Playground,
            Examples and a weekly Digest.
          </p>
          <p>
            I did not plan all of those on day one. Each one came from a question I had already
            tried to answer the slow way.
          </p>
        </Section>

        <Section title="The decisions behind the experience">
          <p>
            Citations come from the backend, never from the model. When I ask a language model to
            cite its sources, it produces something that looks like a citation. Sarvam Log builds
            each citation in code from the retrieved chunk&rsquo;s document version, with the
            source title, original URL, heading, version number and the timestamp it was indexed.
            The model writes the answer; the backend writes the evidence.
          </p>
          <p>
            The assistant is allowed to say no. If the retrieved evidence is not enough, the
            response is a plain &ldquo;I could not find sufficient information&rdquo; in the
            language you asked in. I would rather get a refusal than a confident paragraph built
            on nothing. This was the single hardest behaviour to get right, and I will come back
            to it.
          </p>
          <p>
            Official sources outrank everything else. Ranking gives official Sarvam sources
            priority over approved and third-party material, and freshness only breaks a tie.
            Confidence is capped when the evidence is not official.
          </p>
          <p>
            Sources have honest health states. The Sources page reports healthy, stale and failed.
            Those three states are mutually exclusive. A developer cannot trust a &ldquo;what&rsquo;s
            new&rdquo; page if the system itself does not know what is fresh.
          </p>
          <p>
            The catalogue is browsable without asking a question. Models and APIs have their own
            pages with modality, language, context, product and method filters. Sometimes you want
            to look at a list, not talk to a chatbot.
          </p>
          <p>
            It works in six languages. English, Hindi, Bengali, Tamil, Punjabi and Marathi work end
            to end: question, retrieval, answer, citations and text-to-speech. Indic questions are
            translated to English for retrieval, and the answer comes back in the language you
            asked in with technical identifiers left alone. You can also speak the question and
            listen to the answer.
          </p>
          <p>
            The playground uses your own key. It runs against Sarvam&rsquo;s API with a key you
            paste in, so you can test the thing you just read about. The browser never talks to
            Sarvam directly for the product&rsquo;s own calls, and no provider key ever reaches the
            client bundle.
          </p>
          <p>
            Put together, those decisions follow one path: discover the capability, understand what
            it does, compare your options, make the first call, work out what broke, and keep up
            with what changed.
          </p>
        </Section>

        <Section title="How it works">
          <p>
            The backend is FastAPI with async SQLAlchemy on PostgreSQL and pgvector, on Neon in
            production, with a SQLite fallback for local development and tests. The frontend is
            React, TypeScript and Vite.
          </p>
          <p>
            Ingestion is the part that decides whether anything else can be trusted. A small
            registry seeds the official sources: the documentation, the API reference, the
            changelog, the blog, the pricing and legal pages, and the public GitHub organisation.
            Discovery expands those seeds through sitemaps, the docs <code>llms.txt</code> index
            and the GitHub API. Every page is fetched politely, respecting robots.txt, with an
            allowlist, a check against redirects to internal addresses, retries and size caps.
            Content is extracted to clean text, canonicalised, hashed and versioned. An unchanged
            page is skipped. A changed page creates a new immutable version and a change event with
            a diff summary. Chunks are embedded and stored for retrieval. GitHub Actions runs the
            whole thing every six hours against Neon.
          </p>
          <p>
            Ask is a retrieval pipeline. Detect the language, embed the question as asked,
            translate Indic questions to English so they can match English source material, run
            vector search and keyword search on both, fuse the result lists with Reciprocal Rank
            Fusion, weight by source authority, and require the candidates to clear relevance
            thresholds before they are used as evidence. Then <code>sarvam-105b</code> answers
            strictly from that evidence, and the backend attaches the citations, a deterministic
            confidence level with a plain-language reason, and follow-up questions built only from
            the headings of the sections that were actually cited.
          </p>
          <p>
            There is an evaluation runner in the repository with 120 questions, 20 per language, 17
            answerable and 3 unanswerable in each language. It checks structure: evidence
            retrieved, citations present and resolving to real URLs, keyword coverage, language
            respected, abstention on the unanswerable questions, and latency. It does not score
            answer quality, and I have not claimed it does.
          </p>
        </Section>

        <Section title="What went wrong">
          <p>Four things broke in ways I did not expect.</p>
          <p>
            <strong>Source ownership.</strong> Pages that were not official Sarvam documentation
            were entering the index and showing up as if they belonged there. Several sources
            share a domain, and matching on the domain alone put pages under the wrong source. The
            fix was to match the longest URL path prefix instead, and then run a backfill that
            reassigned documents and merged duplicates. If the source is wrong, every answer built
            on it is wrong, however good the model is.
          </p>
          <p>
            <strong>Stale sources.</strong> Sources health was showing healthy, stale and failed
            counts that contradicted each other at the same time, and the health page, the Sources
            page and the ingestion summary disagreed about when the last successful sync happened.
            One definition now feeds all three.
          </p>
          <p>
            <strong>Abstention.</strong> Ask was refusing questions it could answer. Voice cloning,
            auth errors, fine-tuning, embeddings: the evidence was sitting in the index and the
            assistant said it could not find it. A refusal with the evidence available is worse
            than a slow answer, because the developer leaves thinking the feature does not exist.
          </p>
          <p>
            <strong>Translation pages flooding the feed.</strong> Translation and SEO pages were
            dominating What&rsquo;s New and Changes and pushing real updates down the list. The
            feed looked active and was mostly noise. Those pages are now excluded from the
            developer feeds by default, behind a Website filter you can turn on.
          </p>
          <p>
            What did not work was the obvious first attempt: treating every indexed page as equal,
            then cleaning up the display. Raw Markdown showing in pricing and compare, duplicate
            deprecations, legal entries sitting in pricing, citation markers out of order: all of
            that had the same root cause. The fix had to happen at ingestion, at categorisation and
            at evidence selection. Cleaning the display layer does not fix dirty data underneath.
          </p>
          <p>
            What did work: mutually exclusive source-health states, a cleaned and deduplicated
            compare, pricing and deprecation view, legal and website pages out of the developer
            feeds by default, follow-up questions grounded only in cited evidence, related
            documents filtered for real relevance, confidence capped on non-official evidence, and
            a grounding guard that drops third-party evidence when official evidence exists.
          </p>
        </Section>

        <Section title="What 120 questions told me">
          <p>I wrote the 120 benchmark questions myself. The first run was not a good day.</p>
          <p>
            It told me something I had not expected. The system was not mainly failing on hard
            questions. It was failing on trust. It refused questions it could answer. It produced
            citations that were out of order, duplicated or irrelevant. It showed high confidence
            on answers built from questionable third-party pages. Follow-up questions assumed
            things existed that I had invented in the test.
          </p>
          <p>
            I had expected to spend that week tuning answer quality. I spent it fixing evidence
            quality: which sources are allowed in, which evidence counts as official, when to
            abstain, and when confidence has to come down. A cited answer is only useful if the
            citation actually supports the claim.
          </p>
          <p>
            By 23 December the run was at 111 of 120 with zero errors, up from a first run that
            passed almost nothing. The nine remaining failures were five on auth keyword coverage
            and four on abstention. The same run recorded that the translation step did not fire
            on any of the 120 questions, so the live translation path still needs a proper re-run
            before I claim it works end to end.
          </p>
        </Section>

        <Section title="What I learned">
          <p>
            Documentation existing and documentation being discoverable are different problems.
            Sarvam&rsquo;s documentation is good. I still could not get one answer out of it
            quickly.
          </p>
          <p>
            A correct answer is not enough if the developer cannot verify it. The citations changed
            the product more than any prompt did. Once the evidence is visible, a developer can
            disagree with the answer and check it.
          </p>
          <p>
            A refusal is a feature only when the evidence is genuinely missing. When the evidence
            is there and the system refuses, the developer does not learn that the system is
            cautious. They learn that the feature does not exist.
          </p>
          <p>
            Developer experience is a data problem before it is a UI problem. I spent my first
            pass on the display. The answers stayed wrong until the ingestion and the evidence
            selection were fixed.
          </p>
          <p>
            And the smallest useful version shows you the bigger one. Sarvam Doc was one page and
            one question. I could not have designed the rest of Sarvam Log until I had built that
            first piece and watched where it failed.
          </p>
        </Section>

        <Section title="Where it stands">
          <p>
            Sarvam Log went live on 1 January 2027 at{" "}
            <ExternalLink href="https://sarvamlog.mrsinhaaaa.in/" className="hl-link font-medium">
              sarvamlog.mrsinhaaaa.in
            </ExternalLink>{" "}
            and I shared it publicly that day, with Srishti first.
          </p>
          <p>
            I am not publishing user numbers, because I do not have honest ones yet. The index on
            that day held 1,315 documents from 12 active sources, covering 20 models, 338 APIs, 715
            updates and 667 examples, last synced at 07:34 UTC. The same live check showed most
            sources flagged stale or failed since 22 December, and zero recorded change events. So
            the part of the product I care most about, knowing what changed, is the part that is
            not working yet. It is in the queue.
          </p>
          <p>
            Google indexing was not working at test time either. Searching for the site returned no
            documents, with Search Console, robots.txt and a sitemap in place. I am working through
            that now. It is part of the story and it is not a thing I want to leave out.
          </p>
          <p>
            Launch was not the finish line. The same day it went live it went through manual
            testing, harder testing, an SEO pass and a UI review, and I am still fixing what those
            found.
          </p>
        </Section>

        <Section title="What I would do differently">
          <p>
            I would verify source ownership and data cleanliness before adding a single feature. I
            would test grounding and abstention on day one instead of after launch. I would check
            indexing, meta tags and <code>llms.txt</code> from the start rather than discovering
            them in an SEO test. And I would keep one source of truth for the model list
            everywhere, because the playground and the Models page disagreeing is exactly the
            friction I built this to remove.
          </p>
        </Section>

        <Section title="Closing">
          <p>
            I started this because I wanted one question answered about an API I was already
            using, and I could not get that answer without six tabs and a guess about which page
            was current.
          </p>
          <p>
            Building Sarvam Log taught me that most developer friction is not a missing feature. It
            is information that exists in several places, none of which tells you whether it is
            still true. A search box does not fix that. A citation does.
          </p>
          <p>
            The project is open at{" "}
            <ExternalLink
              href="https://github.com/arpansinhaaaa/Sarvam-Log"
              className="hl-link font-medium"
            >
              github.com/arpansinhaaaa/Sarvam-Log
            </ExternalLink>{" "}
            under the MIT licence, and the live site is{" "}
            <ExternalLink href="https://sarvamlog.mrsinhaaaa.in/" className="hl-link font-medium">
              sarvamlog.mrsinhaaaa.in
            </ExternalLink>
            .
          </p>
        </Section>

        <Section title="Ingestion">
          <p>
            A small source registry seeds the official website, blog, pricing and legal pages, the
            documentation hubs, the machine-readable docs index, the changelog and the public
            GitHub organisation. Discovery expands those seeds through sitemaps, the docs llms.txt
            index and the GitHub API, respecting robots.txt and rate limits.
          </p>
          <p>
            Every page is fetched, extracted (clean Markdown for docs, main-content extraction for
            the marketing site), canonicalised, hashed and versioned. Unchanged pages are skipped;
            meaningful changes create a new immutable version and a change event with a diff
            summary. Chunks are embedded and indexed for retrieval. GitHub Actions runs the crawler
            on a schedule, and a one-time backfill script repaired source ownership, duplicate
            documents, changelog titles and excerpt summaries.
          </p>
        </Section>

        <Section title="Citations">
          <p>
            Citations are never written by the model. The backend builds each citation from the
            retrieved chunk&rsquo;s document version, with the source title, original URL, heading,
            version number and indexed timestamp. Inline markers are sorted E1, E2, and so on. When
            the retrieved evidence is not sufficient, the assistant abstains in the requested
            language instead of guessing.
          </p>
          <p>
            Answers are available in English, Hindi, Bengali, Tamil, Punjabi and Marathi, with
            voice input and text-to-speech. Audio is processed by Sarvam AI and is not stored by
            Sarvam Log.
          </p>
        </Section>

        <Section title="Fixes that mattered">
          <ul className="list-disc space-y-2.5 pl-5 marker:text-muted">
            <li>
              <strong>Source ownership.</strong> Multiple sources share the same domain, so
              attribution now matches the longest URL path prefix instead of the domain alone, and
              a backfill reassigned documents and merged duplicates.
            </li>
            <li>
              <strong>Website and SEO pages.</strong> Landing and translation pages are excluded
              from the default feeds so real documentation, changelog and blog updates surface
              first, with a Website filter to opt in.
            </li>
            <li>
              <strong>Changelog titles and excerpts.</strong> Dated changelog pages get readable
              titles, and excerpt summaries are stripped of raw Markdown so cards read cleanly.
            </li>
            <li>
              <strong>Freshness.</strong> Health, Sources and ingestion summaries share one
              definition of the last successful sync, so the site never shows conflicting dates.
            </li>
            <li>
              <strong>Citations and related documents.</strong> Evidence markers are sorted
              numerically, and related documents exclude the evidence set and score title matches
              above body matches.
            </li>
            <li>
              <strong>Ask permalinks and follow-ups.</strong> Questions can be shared as links that
              re-run the question, and follow-up questions carry the conversation history.
            </li>
            <li>
              <strong>Model and API explorers.</strong> Modality, language, context, product and
              method filters, plus collapsed code examples, keep large catalogues usable.
            </li>
          </ul>
        </Section>

        <Section title="Metrics">
          <p>Live counts from the running index. Nothing here is hand-entered.</p>
          {error ? (
            <div className="mt-4">
              <ErrorMessage error={error} onRetry={() => setReloadNonce((n) => n + 1)} />
            </div>
          ) : stats ? (
            <>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {metricsFrom(stats).map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-xl border border-line bg-surface p-4 shadow-soft"
                  >
                    <dt className="font-mono text-[0.6875rem] font-semibold uppercase tracking-wide text-faint">
                      {metric.label}
                    </dt>
                    <dd className="mt-1 font-display text-2xl font-[460] text-ink">{metric.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-muted">
                Last successful sync: <Timestamp value={stats.last_successful_sync_at} />. Metrics
                generated: <Timestamp value={stats.generated_at} />. Code examples are deduplicated
                across pages. Changes are recorded only when a previously indexed page changes;
                first-time pages are baselines and appear in What&rsquo;s New.
              </p>
            </>
          ) : (
            <p role="status" className="mt-4 text-sm text-muted">
              Loading live metrics…
            </p>
          )}
        </Section>

        <Section title="References">
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            <li>
              Sarvam Log, live site:{" "}
              <ExternalLink href="https://sarvamlog.mrsinhaaaa.in/" className="hl-link">
                https://sarvamlog.mrsinhaaaa.in/
              </ExternalLink>
            </li>
            <li>
              Sarvam Log repository, MIT licence:{" "}
              <ExternalLink
                href="https://github.com/arpansinhaaaa/Sarvam-Log"
                className="hl-link"
              >
                https://github.com/arpansinhaaaa/Sarvam-Log
              </ExternalLink>
            </li>
            <li>
              Live index stats at the time of writing:{" "}
              <ExternalLink href="https://sarvamlog.mrsinhaaaa.in/api/stats" className="hl-link">
                https://sarvamlog.mrsinhaaaa.in/api/stats
              </ExternalLink>
            </li>
            <li>
              Live source list and health:{" "}
              <ExternalLink href="https://sarvamlog.mrsinhaaaa.in/api/sources" className="hl-link">
                https://sarvamlog.mrsinhaaaa.in/api/sources
              </ExternalLink>
            </li>
            <li>
              Sarvam AI documentation:{" "}
              <ExternalLink href="https://docs.sarvam.ai/" className="hl-link">
                https://docs.sarvam.ai/
              </ExternalLink>
            </li>
            <li>
              Sarvam AI changelog:{" "}
              <ExternalLink href="https://docs.sarvam.ai/changelog/" className="hl-link">
                https://docs.sarvam.ai/changelog/
              </ExternalLink>
            </li>
            <li>
              Sarvam AI API pricing:{" "}
              <ExternalLink href="https://www.sarvam.ai/api-pricing" className="hl-link">
                https://www.sarvam.ai/api-pricing
              </ExternalLink>
            </li>
            <li>
              Sarvam AI GitHub organisation:{" "}
              <ExternalLink href="https://github.com/sarvamai" className="hl-link">
                https://github.com/sarvamai
              </ExternalLink>
            </li>
          </ul>
          <p className="text-sm text-muted">
            Sarvam Log is an independent community project and is not affiliated with or endorsed
            by Sarvam AI. Sarvam, Sarvam product names and model names belong to Sarvam AI. All
            indexed content remains the property of its original publishers.
          </p>
        </Section>
      </div>

      <div className="mt-10 rounded-[28px] border border-line bg-surface-2 p-6 shadow-soft">
        <p className="text-sm leading-relaxed text-muted">
          Built by{" "}
          <ExternalLink href="https://mrsinhaaaa.in" className="hl-link font-medium">
            Arpan Sinha
          </ExternalLink>
          . The code is open at{" "}
          <ExternalLink href="https://github.com/arpansinhaaaa/Sarvam-Log" className="hl-link font-medium">
            github.com/arpansinhaaaa/Sarvam-Log
          </ExternalLink>
          . Read more on the{" "}
          <Link to="/about" className="hl-link font-medium">
            About
          </Link>{" "}
          page or the{" "}
          <Link to="/terms" className="hl-link font-medium">
            Terms & Attribution
          </Link>{" "}
          page.
        </p>
      </div>
    </div>
  );
}
