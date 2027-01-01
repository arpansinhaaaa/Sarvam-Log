import { Suspense, lazy, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { EmptyMessage, ErrorMessage, AnswerSkeleton } from "../components/StateMessage";
import { FreshnessNotice } from "../components/FreshnessNotice";
import { Badge, type Tone } from "../components/Badge";
import { ExternalLink } from "../components/ExternalLink";
import { ListenControl } from "../components/ListenControl";
import { VoiceInput } from "../components/VoiceInput";
import { SITE_URL, useSeo } from "../components/Seo";
import { Timestamp } from "../components/Timestamp";
import { useSessionStorage } from "../hooks/useSessionStorage";
import { ApiError, getSharedAnswer, getStats, sendChat, shareAnswer, submitFeedback } from "../services/api";
import { truncate } from "../utils/format";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_CODES,
  SUPPORTED_LANGUAGES,
  type ChatResponse,
  type ChatTurn,
  type FeedbackType,
  type StatsResponse,
} from "../types";

/** Example prompts; buttons simply ask them like a typed question would. */
const SUGGESTED_QUESTIONS = [
  "Why am I getting a 429 from the chat API?",
  "Show me a Python example for Sarvam STT",
  "What is Sarvam-105B's context window?",
  "Which models support Bengali?",
];

/** Knowledge-base entry points below the composer. */
const EXPLORE_LINKS = [
  {
    to: "/models",
    title: "Model Explorer",
    description: "Browse the public model catalogue.",
  },
  {
    to: "/apis",
    title: "API Explorer",
    description: "Find endpoints and code examples.",
  },
  {
    to: "/updates",
    title: "What's New",
    description: "Follow changes across the ecosystem.",
  },
];

/** Native-only labels for the composer's language pills. */
const PILL_LABELS: Record<string, string> = {
  "en-IN": "English",
  "hi-IN": "हिन्दी",
  "bn-IN": "বাংলা",
  "ta-IN": "தமிழ்",
  "pa-IN": "ਪੰਜਾਬੀ",
  "mr-IN": "मराठी",
};

const HISTORY_KEY = "sarvam-intelligence:session-history";
const HISTORY_LIMIT = 8;

// The markdown renderer (react-markdown + remark plugins) is the heaviest
// dependency in the app; load it only when an answer is actually rendered.
const AnswerText = lazy(() =>
  import("../components/AnswerText").then((m) => ({ default: m.AnswerText })),
);
const CitationCard = lazy(() =>
  import("../components/CitationCard").then((m) => ({ default: m.CitationCard })),
);
/** Backend ChatRequest.question constraint (backend/app/schemas/chat.py). */
const MIN_QUESTION_LENGTH = 3;

interface HistoryEntry {
  question: string;
  responseLanguage: string;
  at: string;
}

function newConversationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

type FeedbackStatus = "idle" | "sending" | "sent" | "error";

interface FeedbackState {
  type: FeedbackType | null;
  status: FeedbackStatus;
}

function confidenceTone(level: string): Tone {
  if (level === "high") return "ok";
  if (level === "medium") return "accent";
  if (level === "low") return "warn";
  return "bad";
}

/** POST /api/chat — the multilingual, evidence-first assistant. */
export function AskPage() {
  useSeo({
    title: "Sarvam Log — Developer Intelligence and Discovery Platform for Sarvam AI",
    description:
      "Sarvam Log is a developer intelligence and discovery platform for Sarvam AI. Ask questions about models, APIs, documentation and integrations, and get evidence-backed answers with citations.",
    path: "/",
  });

  const [question, setQuestion] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const questionInputRef = useRef<HTMLTextAreaElement>(null);
  const [responseLanguage, setResponseLanguage] = useState(DEFAULT_LANGUAGE);
  const [conversationId] = useState(newConversationId);
  const [result, setResult] = useState<ChatResponse | null>(null);
  const [askedQuestion, setAskedQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [history, setHistory] = useSessionStorage<HistoryEntry[]>(HISTORY_KEY, []);
  const [feedback, setFeedback] = useState<FeedbackState>({ type: null, status: "idle" });
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueText, setIssueText] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [askedAsFollowUp, setAskedAsFollowUp] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareStatus, setShareStatus] = useState<"idle" | "sending" | "copied" | "error">("idle");
  const [sharedView, setSharedView] = useState(false);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const autoRanRef = useRef(false);
  const reduceMotion = useReducedMotion();

  const trimmed = question.trim();
  const canAsk = trimmed.length >= MIN_QUESTION_LENGTH && !loading;

  // Shareable links: /?a=<id> loads a stored answer; /?q=...&lang=... re-runs the question.
  useEffect(() => {
    if (autoRanRef.current) return;
    const sharedId = searchParams.get("a")?.trim() ?? "";
    if (sharedId) {
      autoRanRef.current = true;
      setSharedLoading(true);
      getSharedAnswer(sharedId)
        .then((shared) => {
          setSharedView(true);
          setAskedQuestion(shared.question);
          setResponseLanguage(shared.response_language);
          // Keep the shared answer as the first turn so a follow-up question
          // sends it as conversation history instead of starting cold.
          setTurns([{ question: shared.question, answer: shared.answer }]);
          setAskedAsFollowUp(false);
          setResult({
            answer: shared.answer,
            detected_language: shared.detected_language ?? shared.response_language,
            response_language: shared.response_language,
            citations: shared.citations,
            related_documents: shared.related_documents,
            retrieval_metadata: shared.retrieval_metadata,
            conversation_id: null,
            generated_at: shared.created_at,
            provider_used: shared.provider_used,
            follow_up_questions: [],
          });
        })
        .catch((err: unknown) => {
          setError(
            err instanceof ApiError
              ? err
              : new ApiError(0, "unknown_error", "The shared answer could not be loaded."),
          );
        })
        .finally(() => setSharedLoading(false));
      return;
    }
    const initialQuestion = searchParams.get("q")?.trim() ?? "";
    if (initialQuestion.length < MIN_QUESTION_LENGTH) return;
    autoRanRef.current = true;
    const requestedLanguage = searchParams.get("lang") ?? "";
    const initialLanguage = LANGUAGE_CODES.includes(requestedLanguage)
      ? requestedLanguage
      : DEFAULT_LANGUAGE;
    setQuestion(initialQuestion);
    setResponseLanguage(initialLanguage);
    void ask(initialQuestion, initialLanguage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  // Live stats strip in the first viewport: real counts from /api/stats, shown
  // only when the response actually carries them (never invented).
  useEffect(() => {
    let cancelled = false;
    getStats()
      .then((result) => {
        if (!cancelled) setStats(result);
      })
      .catch(() => {
        // Best-effort decoration; the strip simply stays hidden.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Warm the lazy answer renderers so an answer never flashes a "Rendering…"
  // state after the card is already on screen.
  useEffect(() => {
    void import("../components/AnswerText");
    void import("../components/CitationCard");
  }, []);

  /** Scrolls back to the composer and focuses it (first-viewport path + sticky bar). */
  function focusComposer() {
    const input = questionInputRef.current;
    if (!input) return;
    if (typeof input.scrollIntoView === "function") {
      input.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    }
    input.focus();
  }

  /** Voice transcript goes into the question box for review; never auto-submits. */
  function handleTranscript(text: string) {
    setQuestion((current) => {
      const existing = current.trimEnd();
      return existing ? `${existing} ${text}` : text;
    });
    setVoiceError(null);
    questionInputRef.current?.focus();
  }

  /** Inline [E#] links expand the sources panel before scrolling to the card. */
  function handleAnswerClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    const link = target?.closest<HTMLAnchorElement>('a[href^="#citation-"]');
    if (!link) return;
    event.preventDefault();
    setSourcesOpen(true);
    const id = link.getAttribute("href")?.slice(1);
    if (!id) return;
    window.setTimeout(() => {
      const element = document.getElementById(id);
      if (element && typeof element.scrollIntoView === "function") {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 160);
  }

  async function ask(questionText: string, language: string) {
    const text = questionText.trim();
    if (text.length < MIN_QUESTION_LENGTH) return;
    const historyTurns = turns.slice(-3);
    setAskedAsFollowUp(historyTurns.length > 0);
    setSharedView(false);
    setShareStatus("idle");
    const currentParams = new URLSearchParams(window.location.search);
    if (currentParams.get("q") !== text || currentParams.get("lang") !== language) {
      setSearchParams({ q: text, lang: language }, { replace: false });
    }
    setLoading(true);
    setError(null);
    setFeedback({ type: null, status: "idle" });
    setIssueOpen(false);
    setIssueText("");
    try {
      const response = await sendChat({
        question: text,
        response_language: language,
        conversation_id: conversationId,
        history: historyTurns.length > 0 ? historyTurns : undefined,
      });
      setResult(response);
      setAskedQuestion(text);
      setTurns((prev) => [...prev, { question: text, answer: response.answer }].slice(-3));
      setLinkCopied(false);
      setSourcesOpen(false);
      setHistory((prev) => {
        if (prev.length > 0 && prev[0].question === text && prev[0].responseLanguage === language) {
          return prev;
        }
        const entry: HistoryEntry = { question: text, responseLanguage: language, at: new Date().toISOString() };
        return [entry, ...prev].slice(0, HISTORY_LIMIT);
      });
    } catch (err) {
      setResult(null);
      setAskedQuestion("");
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(0, "unknown_error", "The answer could not be loaded."),
      );
    } finally {
      setLoading(false);
    }
  }

  async function sendFeedback(type: FeedbackType, message?: string) {
    if (!result) return;
    setFeedback({ type, status: "sending" });
    try {
      await submitFeedback({
        question: askedQuestion,
        answer_reference: result.conversation_id ?? conversationId,
        feedback_type: type,
        message: message?.trim() ? message.trim() : undefined,
      });
      setFeedback({ type, status: "sent" });
      setIssueOpen(false);
      setIssueText("");
    } catch {
      setFeedback({ type, status: "error" });
    }
  }

  function copyPermalink() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(window.location.href).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    });
  }

  async function shareCurrentAnswer() {
    if (!result) return;
    setShareStatus("sending");
    try {
      const shared = await shareAnswer({
        question: askedQuestion,
        answer: result.answer,
        response_language: result.response_language,
        detected_language: result.detected_language,
        citations: result.citations,
        related_documents: result.related_documents,
        retrieval_metadata: result.retrieval_metadata,
        provider_used: result.provider_used,
      });
      setSearchParams({ a: shared.id }, { replace: false });
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(`${SITE_URL}${shared.share_path}`);
      }
      setShareStatus("copied");
      window.setTimeout(() => setShareStatus("idle"), 2500);
    } catch {
      setShareStatus("error");
    }
  }

  function startNewConversation() {
    setTurns([]);
    setResult(null);
    setAskedQuestion("");
    setError(null);
    setQuestion("");
    setAskedAsFollowUp(false);
    setLinkCopied(false);
    setSharedView(false);
    setShareStatus("idle");
    setSearchParams({}, { replace: true });
  }

  const abstained = result !== null && !result.retrieval_metadata.sufficient_evidence;
  const meta = result?.retrieval_metadata;
  // Landing mode: nothing has been asked in this visit yet, so the headline
  // owns the page. The first question fades it out in favour of reading mode.
  const landing = !loading && !sharedLoading && error === null && result === null;

  return (
    <div>
      <AnimatePresence initial={false}>
        {landing ? (
          <motion.div
            key="hero"
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: reduceMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="pb-8 pt-2 sm:pt-6"
          >
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                independent · evidence-cited
              </span>
              <span className="inline-flex items-center rounded-full border border-line bg-surface-2 px-3 py-1 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
                6 languages
              </span>
            </div>
            <h1 className="font-display text-center text-[clamp(2.5rem,6vw,5rem)] font-[460] lowercase leading-[0.98] tracking-tight text-ink xl:relative xl:left-1/2 xl:w-max xl:-translate-x-1/2 xl:whitespace-nowrap">
              ask anything about{" "}
              <ExternalLink href="https://www.sarvam.ai/" className="hl-link">
                sarvam.ai
              </ExternalLink>
            </h1>
            <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-muted">
              Sarvam Log is a{" "}
              <span className="hl hl-peach">developer intelligence and discovery platform</span> for
              Sarvam AI. Explore models, APIs, documentation, blogs, changelogs, integrations, and
              troubleshooting — or simply ask a question and get clear,{" "}
              <span className="hl hl-blue">evidence-backed answers</span>.
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* The ask notepad — the reference site's Windows 95 Notepad guestbook,
          adapted to a question composer. Chrome is decorative (aria-hidden);
          the label, textarea, pills and Ask button carry the behaviour. */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void ask(question, responseLanguage);
        }}
        className="notepad"
      >
        <div className="notepad-titlebar" aria-hidden="true">
          <span>Ask.txt - Notepad</span>
          <span className="flex items-center gap-1.5">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-white/60 text-[0.5rem] leading-none">−</span>
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-white/60 text-[0.5rem] leading-none">□</span>
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-white/60 text-[0.5rem] leading-none">×</span>
          </span>
        </div>
        <div className="notepad-menubar" aria-hidden="true">
          <span>File</span>
          <span>Edit</span>
          <span>Format</span>
          <span>View</span>
          <span>Help</span>
        </div>
        <div className="notepad-editor">
          <label
            htmlFor="question-input"
            className="mb-1.5 block font-mono text-[0.6875rem] font-medium lowercase text-[#808080]"
          >
            Your question
          </label>
          <textarea
            id="question-input"
            name="question"
            ref={questionInputRef}
            rows={3}
            maxLength={2000}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="e.g. What is the difference between Saaras and Bulbul?"
            className="notepad-input"
          />
          {trimmed.length > 0 && trimmed.length < MIN_QUESTION_LENGTH ? (
            <p className="mt-1.5 text-xs text-[#808080]">
              Please enter at least {MIN_QUESTION_LENGTH} characters.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-t border-[#808080] px-2 py-2">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Answer language">
            {LANGUAGE_CODES.map((code) => {
              const active = responseLanguage === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setResponseLanguage(code)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium lowercase transition-colors duration-150 ease-smooth ${
                    active ? "bg-[#ffb48c] text-black" : "text-[#5a5a5a] hover:text-black"
                  }`}
                >
                  {PILL_LABELS[code] ?? SUPPORTED_LANGUAGES[code]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="notepad-charcount" aria-live="off">
              {question.length}/2000
            </span>
            <VoiceInput
              onTranscript={handleTranscript}
              onError={setVoiceError}
              disabled={loading}
            />
            <button type="submit" disabled={!canAsk} className="notepad-btn">
              {loading ? "Asking…" : "Ask"}
            </button>
          </div>
        </div>
      </form>

      {voiceError ? (
        <p role="alert" className="mt-2 text-xs text-bad">
          {voiceError}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted">
        Audio is processed by Sarvam AI and is not stored by Sarvam Log.
      </p>

      <FreshnessNotice />

      <div aria-live="polite" className="mt-8">
        {loading || sharedLoading ? (
          <AnswerSkeleton />
        ) : error ? (
          <ErrorMessage
            error={error}
            onRetry={askedQuestion || trimmed ? () => void ask(askedQuestion || trimmed, responseLanguage) : undefined}
          />
        ) : result ? (
          <motion.article
            key={`${result.generated_at}-${result.conversation_id ?? "session"}`}
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="paper rounded-[28px] border border-paper-line p-5 shadow-lift sm:p-6"
          >
            <div className="sticky top-20 z-30 -mx-2 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border-b border-paper-line bg-paper px-2 py-1.5 shadow-sm">
              <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-faint">
                {sharedView ? "Shared answer" : `You asked${askedAsFollowUp ? " · follow-up" : ""}`}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={focusComposer}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
                >
                  Ask a follow-up
                </button>
                {!sharedView ? (
                  <button
                    type="button"
                    onClick={() => void shareCurrentAnswer()}
                    disabled={shareStatus === "sending"}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2 disabled:opacity-50"
                  >
                    {shareStatus === "sending"
                      ? "Sharing…"
                      : shareStatus === "copied"
                        ? "Share link copied"
                        : "Share answer"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={copyPermalink}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
                >
                  {linkCopied ? "Link copied" : "Copy link"}
                </button>
                <button
                  type="button"
                  onClick={startNewConversation}
                  className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-all duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
                >
                  {sharedView ? "Ask your own question" : "New conversation"}
                </button>
              </div>
            </div>
            <span role="status" aria-live="polite" className="sr-only">
              {linkCopied
                ? "Link copied to clipboard."
                : shareStatus === "copied"
                  ? "Share link copied to clipboard."
                  : ""}
            </span>
            {shareStatus === "error" ? (
              <p role="alert" className="mt-2 text-xs text-bad">
                The answer could not be shared. Please try again.
              </p>
            ) : null}
            <p className="mt-1 text-sm leading-relaxed text-muted">{askedQuestion}</p>
            {sharedView ? (
              <p className="mt-1.5 text-xs text-muted">
                This is a saved answer someone shared. Ask a follow-up below, or ask your own question.
              </p>
            ) : null}
            {meta?.confidence ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone={confidenceTone(meta.confidence.level)}>
                  {`${meta.confidence.level} confidence`}
                </Badge>
                <span className="text-sm text-muted">{meta.confidence.reason}</span>
              </div>
            ) : null}

            <h2 className="mt-5 scroll-mt-36 font-display text-lg font-[460] lowercase text-ink">Answer</h2>
            <ListenControl text={result.answer} languageCode={result.response_language} />
            <div className="mt-2.5" onClick={handleAnswerClick}>
              <Suspense
                fallback={
                  <div className="space-y-2" aria-hidden="true">
                    <div className="skeleton-line h-4 w-2/3" />
                    <div className="skeleton-line h-4 w-full" />
                  </div>
                }
              >
                <AnswerText answer={result.answer} citations={result.citations} />
              </Suspense>
            </div>

            {abstained ? (
              <p className="mt-4 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm leading-relaxed text-muted">
                The indexed knowledge base did not contain sufficient evidence for this question,
                so no grounded answer was generated. Citations below only appear when evidence was
                found.
              </p>
            ) : null}

            {result.citations.length > 0 ? (
              <motion.section
                aria-label="Sources"
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduceMotion ? 0 : 0.05, duration: reduceMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="mt-6 scroll-mt-36"
              >
                <h3 className="font-display text-base font-[460] text-ink">
                  <button
                    type="button"
                    aria-expanded={sourcesOpen}
                    aria-controls="sources-panel"
                    onClick={() => setSourcesOpen((open) => !open)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg py-1 text-left transition-colors duration-150 ease-smooth hover:text-accent-text"
                  >
                    <span>Sources ({result.citations.length})</span>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className={`shrink-0 text-muted transition-transform duration-150 ease-smooth ${
                        sourcesOpen ? "rotate-180" : ""
                      }`}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                </h3>
                <div
                  id="sources-panel"
                  aria-hidden={!sourcesOpen}
                  inert={!sourcesOpen}
                  className={`grid transition-[grid-template-rows] duration-150 ease-smooth ${
                    sourcesOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="mt-1 text-xs text-muted">
                      The numbered evidence behind the answer's inline markers.
                    </p>
                    <Suspense
                      fallback={
                        <div className="mt-3 space-y-2" aria-hidden="true">
                          <div className="skeleton-line h-14 w-full" />
                        </div>
                      }
                    >
                      <ul className="mt-3 space-y-3">
                        {result.citations.map((citation) => (
                          <CitationCard key={citation.evidence_id} citation={citation} />
                        ))}
                      </ul>
                    </Suspense>
                  </div>
                </div>
              </motion.section>
            ) : null}

            {result.related_documents.length > 0 ? (
              <motion.section
                aria-label="Related documents"
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduceMotion ? 0 : 0.08, duration: reduceMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="mt-6 scroll-mt-36"
              >
                <h3 className="font-display text-base font-[460] text-ink">Related documents</h3>
                <ul className="mt-2.5 space-y-1.5 text-sm">
                  {result.related_documents.map((document) => (
                    <li key={document.document_id} className="flex flex-wrap items-baseline gap-2">
                      <ExternalLink href={document.url} className="hl-link text-sm">
                        {document.title}
                      </ExternalLink>
                      {document.category ? (
                        <span className="font-mono text-xs text-faint">{document.category}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </motion.section>
            ) : null}

            {!sharedView && (result.follow_up_questions?.length ?? 0) > 0 ? (
              <section aria-label="Follow-up questions" className="mt-6">
                <h3 className="font-display text-base font-[460] text-ink">Follow-up questions</h3>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {result.follow_up_questions?.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      disabled={loading}
                      onClick={() => void ask(suggestion, responseLanguage)}
                      className="rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-ink transition-colors duration-150 ease-smooth hover:border-line-strong disabled:opacity-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <div className="mt-6 border-t border-line pt-4">
              <dl className="flex flex-wrap gap-x-6 gap-y-1 font-mono text-xs text-muted">
                <div className="flex gap-1.5">
                  <dt>Generated:</dt>
                  <dd>
                    <Timestamp value={result.generated_at} />
                  </dd>
                </div>
                <div className="flex gap-1.5">
                  <dt>Response language:</dt>
                  <dd>{SUPPORTED_LANGUAGES[result.response_language] ?? result.response_language}</dd>
                </div>
                {meta?.detected_language ? (
                  <div className="flex gap-1.5">
                    <dt>Detected question language:</dt>
                    <dd>{SUPPORTED_LANGUAGES[meta.detected_language] ?? meta.detected_language}</dd>
                  </div>
                ) : null}
                {meta ? (
                  <div className="flex gap-1.5">
                    <dt>Evidence used:</dt>
                    <dd>{`${meta.evidence_count} of ${meta.candidate_count} candidates`}</dd>
                  </div>
                ) : null}
              </dl>

              <div className="mt-4">
                {feedback.status === "sent" ? (
                  <p className="text-sm text-ok">
                    Thank you — your feedback was recorded
                    {feedback.type === "issue" ? ", and the issue will be reviewed" : ""}.
                  </p>
                ) : (
                  <>
                    <p className="font-display text-base font-[460] text-ink">Was this answer helpful?</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={feedback.status === "sending"}
                        onClick={() => void sendFeedback("helpful")}
                        className="btn-secondary"
                      >
                        Helpful
                      </button>
                      <button
                        type="button"
                        disabled={feedback.status === "sending"}
                        onClick={() => void sendFeedback("not_helpful")}
                        className="btn-secondary"
                      >
                        Not helpful
                      </button>
                      <button
                        type="button"
                        aria-expanded={issueOpen}
                        disabled={feedback.status === "sending"}
                        onClick={() => setIssueOpen((open) => !open)}
                        className="btn-secondary"
                      >
                        Report an issue
                      </button>
                    </div>
                    {feedback.status === "sending" ? (
                      <p role="status" className="mt-2 text-sm text-muted">
                        Submitting feedback…
                      </p>
                    ) : null}
                    {feedback.status === "error" ? (
                      <p role="alert" className="mt-2 text-sm text-bad">
                        The feedback could not be submitted. Please try again shortly.
                      </p>
                    ) : null}

                    {issueOpen ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void sendFeedback("issue", issueText);
                        }}
                        className="mt-3"
                      >
                        <label htmlFor="issue-message" className="block text-sm text-muted">
                          What went wrong? (optional)
                        </label>
                        <textarea
                          id="issue-message"
                          rows={2}
                          maxLength={1000}
                          value={issueText}
                          onChange={(event) => setIssueText(event.target.value)}
                          className="input-field mt-1.5"
                        />
                        <button
                          type="submit"
                          disabled={feedback.status === "sending"}
                          className="btn-secondary mt-2"
                        >
                          Send report
                        </button>
                      </form>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </motion.article>
        ) : (
          <EmptyMessage
            title="Ask a question to get started."
            hint="Answers come only from the indexed public knowledge base. If the evidence is insufficient, the assistant says so instead of guessing."
          />
        )}
      </div>

      {landing ? (
        <section aria-label="Start here" className="mt-10">
          <div className="grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={focusComposer}
              className="rounded-xl border border-line bg-surface p-4 text-left shadow-soft transition-colors duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
            >
              <span className="block font-display text-base font-[460] text-ink">
                Ask with citations
              </span>
              <span className="mt-1 block text-sm text-muted">
                Ask a question and get an answer backed by numbered sources.
              </span>
            </button>
            <Link
              to="/updates"
              className="rounded-xl border border-line bg-surface p-4 shadow-soft transition-colors duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
            >
              <span className="block font-display text-base font-[460] text-ink">
                Track changes
              </span>
              <span className="mt-1 block text-sm text-muted">
                Follow model, API and changelog updates as they are detected.
              </span>
            </Link>
            <Link
              to="/compare"
              className="rounded-xl border border-line bg-surface p-4 shadow-soft transition-colors duration-150 ease-smooth hover:border-line-strong hover:bg-surface-2"
            >
              <span className="block font-display text-base font-[460] text-ink">
                Compare models
              </span>
              <span className="mt-1 block text-sm text-muted">
                Put 2-3 models side by side: context, pricing, languages, status.
              </span>
            </Link>
          </div>
          {stats && typeof stats.documents_total === "number" ? (
            <p
              aria-label="Knowledge base stats"
              className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted"
            >
              <span>{stats.documents_total} documents indexed</span>
              <span>{stats.models_total} models</span>
              <span>{stats.apis_total} APIs</span>
              <span>{stats.sources_active} sources enabled</span>
              <span>
                {stats.last_successful_sync_at ? (
                  <>
                    Last sync: <Timestamp value={stats.last_successful_sync_at} />
                  </>
                ) : (
                  "No knowledge sync has completed yet"
                )}
              </span>
            </p>
          ) : null}
          <div className="mt-6">
            <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
              Try asking
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((suggested) => (
                <button
                  key={suggested}
                  type="button"
                  disabled={loading}
                  onClick={() => void ask(suggested, responseLanguage)}
                  className="rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-sm text-ink transition-colors duration-150 ease-smooth hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {suggested}
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section aria-label="Recent questions in this session" className="mt-12">
        <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
          Recent questions in this session
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            No questions yet. Your conversation starts here.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {history.map((entry) => (
              <li key={`${entry.question}-${entry.at}`}>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void ask(entry.question, entry.responseLanguage)}
                  className="flex w-full items-baseline justify-between gap-3 py-2.5 text-left transition-colors duration-150 ease-smooth hover:bg-surface-2 disabled:opacity-50"
                >
                  <span className="text-sm text-ink">{truncate(entry.question, 140)}</span>
                  <span className="shrink-0 font-mono text-xs text-faint" aria-hidden="true">
                    {entry.responseLanguage}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Explore the knowledge base" className="mt-12">
        <h2 className="font-display text-xl font-[460] lowercase tracking-tight text-ink">
          Explore the knowledge base
        </h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {EXPLORE_LINKS.map(({ to, title, description }) => (
            <li key={to}>
              <Link
                to={to}
                className="group flex w-full items-baseline justify-between gap-3 py-2.5 transition-colors duration-150 ease-smooth hover:bg-surface-2"
              >
                <span className="min-w-0">
                  <span className="block text-[0.9375rem] font-medium text-ink">{title}</span>
                  <span className="mt-0.5 block text-sm text-muted">{description}</span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-sm text-faint transition-colors duration-150 ease-smooth group-hover:text-accent-text">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
