import { Link } from "react-router-dom";

import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";

/**
 * Honest project positioning (Rules.md §1) and methodology. No invented
 * claims, no fabricated capability or freshness statements.
 */
export function AboutPage() {
  useSeo({
    title: "About Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI",
    description:
      "How Sarvam Log, a developer intelligence and discovery platform for Sarvam AI, indexes public documentation, answers in six Indian languages with citations, and stays fresh through automated crawling.",
    path: "/about",
  });

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="Mission"
        title="About Sarvam Log"
        description="A developer intelligence and discovery platform for Sarvam AI, built independently by the community."
      />

      <div className="space-y-10">
        <section>
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            What this project is
          </h2>
          <div className="mt-3 space-y-3 text-[0.9375rem] leading-relaxed text-ink">
            <p>
              Sarvam Log is an <strong>independent, community-built</strong> developer
              intelligence and discovery platform for Sarvam AI, created and owned by{" "}
              <ExternalLink href="https://mrsinhaaaa.in" className="hl-link font-medium">Arpan Sinha</ExternalLink>.
              It helps developers explore{" "}
              <strong>publicly available information about Sarvam AI</strong> — models, APIs,
              announcements, pricing pages and documentation — through a continuously updated,
              multilingual knowledge base.
            </p>
            <p>
              It is <strong>not an official Sarvam AI product</strong>. Sarvam AI has not
              commissioned, endorsed, or partnered on this project, and nothing here should be read
              as implying an affiliation.
            </p>
          </div>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            How the knowledge base is built
          </h2>
          <ul className="mt-3 list-disc space-y-2.5 pl-5 text-[0.9375rem] leading-relaxed text-ink marker:text-muted">
            <li>
              <strong>Approved public sources.</strong> Sarvam Log only collects publicly
              accessible pages from an approved source registry: Sarvam's official website, official
              API documentation, and public GitHub repositories and releases. It respects
              robots.txt, site terms and rate limits, and never accesses private or authenticated
              content.
            </li>
            <li>
              <strong>Versioned documents.</strong> Every indexed page is stored as an immutable
              version. When meaningful content changes, a new version and a change event are
              recorded, so older information is never silently overwritten.
            </li>
            <li>
              <strong>Citations from real records.</strong> Answers are generated from retrieved
              evidence, and every citation is built by the backend from an actual indexed document
              version — with the source title, original URL, relevant heading and indexed
              timestamp. When the knowledge base does not contain sufficient evidence, the
              assistant says so instead of guessing.
            </li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">Languages</h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">
            Questions are supported in six languages: English, Hindi, Bengali, Tamil, Punjabi and
            Marathi. Most indexed source material is in English; retrieval and answer generation
            bridge the two, and citations always point to the original source document.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Data freshness
          </h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">
            The knowledge base is refreshed automatically on a schedule per source type. The footer
            shows the time of the last successful sync from the backend's health endpoint. Pages
            and answers always display the timestamps of the versions they came from, so you can
            judge how current any piece of information is.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Engineering in the open
          </h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">
            The project is developed in the open, alongside the architecture notes and engineering
            rules that govern how sources are collected, cited and kept honest. This frontend only
            renders information returned by the project's own backend API.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">Feedback</h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">
            Every answer can be marked helpful, not helpful, or reported with an issue. Feedback is
            stored without accounts and used to evaluate answer and citation quality.
          </p>
        </section>
      </div>

      <div className="mt-10 rounded-[28px] border border-line bg-surface-2 p-6 shadow-soft">
        <p className="text-sm leading-relaxed text-muted">
          The fine print — independence, attribution and warranty — lives on the{" "}
          <Link
            to="/terms"
            className="hl-link font-medium"
          >
            Terms & Attribution
          </Link>{" "}
          page.
        </p>
      </div>
    </div>
  );
}
