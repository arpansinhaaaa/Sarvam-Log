import { Link } from "react-router-dom";

import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";
import { Toc } from "../components/Toc";

/**
 * Fine print that keeps the project's positioning honest (Rules.md §1):
 * independent, unaffiliated, evidence-cited. Written plainly — no legalese.
 */
export function TermsPage() {
  useSeo({
    title: "Terms & Attribution | Sarvam Log",
    description:
      "The independent status of Sarvam Log, a developer intelligence and discovery platform for Sarvam AI, attribution of Sarvam AI trademarks, and accuracy and freshness notes for an automatically indexed knowledge base.",
    path: "/terms",
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Fine print"
        title="Terms & Attribution"
        description="The short, honest version of what this site is and how its content may be relied upon."
      />

      <Toc
        items={[
          { id: "independent-project", label: "An independent project" },
          { id: "attribution", label: "Attribution" },
          { id: "accuracy-and-freshness", label: "Accuracy and freshness" },
          { id: "no-warranty", label: "No warranty" },
          { id: "crawling", label: "Crawling" },
        ]}
      />

      <div className="space-y-8">
        <section id="independent-project" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            An independent project
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Sarvam Log is an independent, community-built developer intelligence and discovery
            platform for Sarvam AI, created and owned by{" "}
            <ExternalLink href="https://mrsinhaaaa.in" className="hl-link font-medium">Arpan Sinha</ExternalLink>.
            It is not an official Sarvam
            AI product, service, or website, and it is not maintained by, affiliated with, or
            endorsed by Sarvam AI. All information here is drawn from publicly available Sarvam AI
            material.
          </p>
        </section>

        <section id="attribution" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Attribution
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            &ldquo;Sarvam&rdquo;, &ldquo;Sarvam AI&rdquo;, model names, product names and related
            marks belong to Sarvam AI. They are used here only to identify and link to that public
            material. Every answer on this site carries numbered citations that open the original
            source; the cited source, not this site, is authoritative.
          </p>
        </section>

        <section id="accuracy-and-freshness" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Accuracy and freshness
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Content is assembled automatically by a crawler and a retrieval pipeline. It can be
            incomplete, out of date, or wrong. Each citation shows the version and indexed date of
            its evidence, so you can judge freshness yourself. Follow the citation before relying on
            a claim.
          </p>
        </section>

        <section id="no-warranty" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            No warranty
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            This site and its answers are provided as-is, without warranty of any kind. The site is
            a knowledge aid, not a substitute for official documentation.
          </p>
        </section>

        <section id="crawling" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Crawling
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            The knowledge base is built only from publicly available pages, and the crawler respects
            robots.txt. If you maintain a page that is indexed here and would like it removed,
            contact the project maintainer directly.
          </p>
        </section>
      </div>

      <div className="mt-10 rounded-[28px] border border-line bg-surface-2 p-6 shadow-soft">
        <p className="text-sm leading-relaxed text-muted">
          Curious how answers are produced, cited, and kept fresh? The{" "}
          <Link
            to="/about"
            className="hl-link font-medium"
          >
            About page
          </Link>{" "}
          explains the methodology.
        </p>
      </div>
    </div>
  );
}
