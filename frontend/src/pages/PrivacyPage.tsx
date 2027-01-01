import { Link } from "react-router-dom";

import { ExternalLink } from "../components/ExternalLink";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";
import { Toc } from "../components/Toc";

/**
 * Privacy policy written from the actual implementation: what the database
 * stores, what stays in the browser tab, and which third parties receive data.
 * No accounts, no cookies, no analytics.
 */
export function PrivacyPage() {
  useSeo({
    title: "Privacy Policy | Sarvam Log",
    description:
      "What Sarvam Log stores (anonymous shared answers and feedback), what stays in your browser tab (theme, session history, playground key, admin token), and which third parties receive data. No accounts, no tracking cookies.",
    path: "/privacy",
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Privacy"
        title="Privacy Policy"
        description="What Sarvam Log stores, what stays in your browser tab, and what is sent to third parties. Written from the actual implementation, not boilerplate."
      />

      <Toc
        items={[
          { id: "independent-project", label: "Independent project" },
          { id: "no-accounts", label: "No accounts, no cookies" },
          { id: "what-is-stored", label: "What is stored" },
          { id: "rate-limiting", label: "Rate limiting" },
          { id: "voice", label: "Voice input and audio" },
          { id: "browser-tab", label: "Browser tab storage" },
          { id: "third-parties", label: "Third parties" },
          { id: "server-logs", label: "Server logs" },
          { id: "removal-requests", label: "Removal requests" },
        ]}
      />

      <div className="space-y-8">
        <section id="independent-project" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Independent project
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Sarvam Log is an independent, community-built developer intelligence and discovery
            platform for Sarvam AI, created and owned by{" "}
            <ExternalLink href="https://mrsinhaaaa.in" className="hl-link font-medium">
              Arpan Sinha
            </ExternalLink>
            . It is not an official Sarvam AI product, service, or website, and it is not
            maintained by, affiliated with, or endorsed by Sarvam AI. See{" "}
            <Link to="/terms" className="hl-link font-medium">
              Terms &amp; Attribution
            </Link>{" "}
            for the full statement.
          </p>
        </section>

        <section id="no-accounts" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            No accounts, no cookies, no analytics
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Sarvam Log has no sign-up, login, or user accounts. It sets no cookies and runs no
            analytics, advertising, or tracking scripts. Nothing is shared with data brokers.
          </p>
        </section>

        <section id="what-is-stored" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            What is stored in the database
          </h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
            <li>
              <span className="font-medium text-ink">Indexed public material.</span> Documents,
              versions, chunks, change events, sources and ingestion jobs built from publicly
              available Sarvam AI pages. The crawler respects robots.txt.
            </li>
            <li>
              <span className="font-medium text-ink">Shared answers.</span> Only when you press
              &ldquo;Share answer&rdquo;: the question, the answer, response and detected language,
              citations, related documents, retrieval metadata, whether the model provider was used,
              and a timestamp. Each shared answer gets a random id in the link (
              <code>/?a=&lt;id&gt;</code>). No user id and no IP address are stored with it.
            </li>
            <li>
              <span className="font-medium text-ink">Feedback.</span> When you press Helpful, Not
              helpful, or Report an issue: the question, the answer reference, the feedback type,
              an optional message you write, and a timestamp. No user id and no IP address are
              stored with it.
            </li>
            <li>
              <span className="font-medium text-ink">Chat questions are not stored.</span> Asking a
              question does not save the question or answer unless you choose to share the answer.
            </li>
          </ul>
        </section>

        <section id="rate-limiting" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Rate limiting
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Public endpoints use your client IP address only to enforce per-minute rate limits. The
            IP is kept in server memory, or briefly in Redis with a 60-second expiry when a shared
            limiter is configured. It is not written to the database.
          </p>
        </section>

        <section id="voice" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Voice input and audio playback
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            A voice clip is forwarded to Sarvam&rsquo;s speech-to-text service for transcription
            and is not written to disk or the database; only the transcript is returned to your
            browser for review. &ldquo;Listen&rdquo; sends the answer text to Sarvam&rsquo;s
            text-to-speech service and streams the audio back with{" "}
            <code>Cache-Control: no-store</code>; the audio is not stored.
          </p>
        </section>

        <section id="browser-tab" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            What stays in your browser tab
          </h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
            <li>
              <span className="font-medium text-ink">Theme choice.</span> Your light or dark
              preference is saved in <code>localStorage</code> under <code>si-theme</code>.
            </li>
            <li>
              <span className="font-medium text-ink">Session history.</span> Your recent questions
              in this tab (last 8) are kept in <code>sessionStorage</code> under{" "}
              <code>sarvam-intelligence:session-history</code> and cleared when the tab closes.
            </li>
            <li>
              <span className="font-medium text-ink">Playground API key.</span> If you enter a key
              on the Playground, it is kept in <code>sessionStorage</code> under{" "}
              <code>sarvam-log:playground-key</code> for this tab only. It is sent directly from
              your browser to <code>api.sarvam.ai</code> and is never sent to the Sarvam Log
              backend, stored in the database, or logged.
            </li>
            <li>
              <span className="font-medium text-ink">Admin token.</span> If you enter the admin
              token on the feedback analytics page, it is kept in <code>sessionStorage</code> under{" "}
              <code>sarvam-log:admin-token</code> for this tab only and sent as the{" "}
              <code>X-Admin-Token</code> header.
            </li>
            <li>
              <span className="font-medium text-ink">List cache.</span> Recently loaded list pages
              are cached in memory for the tab and are not persisted.
            </li>
          </ul>
        </section>

        <section id="third-parties" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Third parties that receive data
          </h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted">
            <li>
              <span className="font-medium text-ink">Sarvam AI API.</span> Questions, retrieved
              evidence, translation input, voice clips and answer text are sent to Sarvam AI&rsquo;s
              API to generate answers, embeddings, translations, transcripts and speech. Playground
              requests go from your browser to <code>api.sarvam.ai</code> with your own key.
            </li>
            <li>
              <span className="font-medium text-ink">Neon.</span> The PostgreSQL database that
              stores the indexed material, shared answers and feedback is hosted on Neon.
            </li>
            <li>
              <span className="font-medium text-ink">Vercel.</span> The frontend and backend are
              hosted on Vercel, which processes requests to serve the site.
            </li>
            <li>
              <span className="font-medium text-ink">GitHub Actions.</span> The scheduled ingestion
              job runs on GitHub Actions and writes indexed public material to the database.
            </li>
          </ul>
        </section>

        <section id="server-logs" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Server logs
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Server logs record operational details such as response language, evidence and citation
            counts, latency, and error codes. The chat log line does not include your question
            text. Unexpected errors log the request method and path.
          </p>
        </section>

        <section id="removal-requests" className="scroll-mt-28">
          <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
            Removal requests
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            If you maintain a page that is indexed here and would like it removed, or you want a
            shared answer or feedback entry removed, contact the project maintainer directly via{" "}
            <ExternalLink href="https://mrsinhaaaa.in" className="hl-link font-medium">
              mrsinhaaaa.in
            </ExternalLink>
            .
          </p>
        </section>
      </div>

      <div className="mt-10 rounded-[28px] border border-line bg-surface-2 p-6 shadow-soft">
        <p className="text-sm leading-relaxed text-muted">
          Curious how answers are produced, cited, and kept fresh? The{" "}
          <Link to="/about" className="hl-link font-medium">
            About page
          </Link>{" "}
          explains the methodology.
        </p>
      </div>
    </div>
  );
}
