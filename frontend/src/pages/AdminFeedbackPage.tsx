import { useState } from "react";

import { Badge } from "../components/Badge";
import { PageHeader } from "../components/PageHeader";
import { useSeo } from "../components/Seo";
import { ErrorMessage } from "../components/StateMessage";
import { Timestamp } from "../components/Timestamp";
import { ApiError, getFeedbackAnalytics } from "../services/api";
import type { FeedbackAnalytics } from "../types";

const TOKEN_STORAGE = "sarvam-log:admin-token";

function readStoredToken(): string {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE) ?? "";
  } catch {
    return "";
  }
}

/** Admin-only answer feedback analytics (token kept in this tab only). */
export function AdminFeedbackPage() {
  useSeo({
    title: "Feedback Analytics — Sarvam Log Admin",
    description: "Answer feedback analytics for the Sarvam Log administrator.",
    path: "/admin/feedback",
    noindex: true,
  });

  const [token, setToken] = useState(readStoredToken);
  const [analytics, setAnalytics] = useState<FeedbackAnalytics | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);

  function updateToken(value: string) {
    setToken(value);
    try {
      if (value) window.sessionStorage.setItem(TOKEN_STORAGE, value);
      else window.sessionStorage.removeItem(TOKEN_STORAGE);
    } catch {
      // Storage unavailable: keep the token in memory for this tab only.
    }
  }

  async function load() {
    if (!token.trim()) {
      setError(new ApiError(0, "missing_token", "Enter the admin token first."));
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setAnalytics(await getFeedbackAnalytics(token.trim()));
    } catch (err) {
      setAnalytics(null);
      setError(
        err instanceof ApiError
          ? err
          : new ApiError(0, "unknown_error", "Feedback analytics could not be loaded."),
      );
    } finally {
      setLoading(false);
    }
  }

  const helpfulRate =
    analytics?.helpful_rate !== null && analytics?.helpful_rate !== undefined
      ? `${Math.round(analytics.helpful_rate * 100)}%`
      : "not available";

  return (
    <div>
      <PageHeader
        eyebrow="Admin"
        title="Feedback Analytics"
        description="Aggregate answer feedback from the Ask page. Protected by the admin token; the token stays in this browser tab only."
      />

      <section className="rounded-xl border border-line bg-surface p-5 shadow-soft">
        <label htmlFor="admin-token" className="block text-sm font-medium text-ink">
          Admin token
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            id="admin-token"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(event) => updateToken(event.target.value)}
            className="input-field max-w-md flex-1"
          />
          <button type="button" onClick={() => void load()} disabled={loading} className="btn-primary">
            {loading ? "Loading…" : "Load analytics"}
          </button>
        </div>
      </section>

      {error ? (
        <div className="mt-5">
          <ErrorMessage error={error} onRetry={() => void load()} />
        </div>
      ) : null}

      {analytics ? (
        <div className="mt-6 space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-surface p-4 shadow-soft">
              <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                Total responses
              </p>
              <p className="mt-1 font-display text-2xl font-[460] text-ink">{analytics.total}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4 shadow-soft">
              <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                Helpful rate
              </p>
              <p className="mt-1 font-display text-2xl font-[460] text-ink">{helpfulRate}</p>
            </div>
            <div className="rounded-xl border border-line bg-surface p-4 shadow-soft">
              <p className="font-display text-[0.6875rem] font-[460] lowercase tracking-tight text-faint">
                By type
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.entries(analytics.by_type).map(([type, count]) => (
                  <Badge key={type} tone={type === "helpful" ? "ok" : type === "issue" ? "bad" : "warn"}>
                    {type}: {count}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <section>
            <h2 className="font-display text-lg font-[460] text-ink">Daily breakdown</h2>
            {analytics.daily.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No feedback has been recorded yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface shadow-soft">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface-2">
                    <tr className="font-display text-xs font-[460] lowercase tracking-tight text-muted">
                      <th scope="col" className="px-4 py-2.5 font-[460]">Date</th>
                      <th scope="col" className="px-4 py-2.5 font-[460]">Helpful</th>
                      <th scope="col" className="px-4 py-2.5 font-[460]">Not helpful</th>
                      <th scope="col" className="px-4 py-2.5 font-[460]">Issues</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {analytics.daily.map((day) => (
                      <tr key={day.date}>
                        <td className="px-4 py-2.5 font-mono text-xs text-ink">{day.date}</td>
                        <td className="px-4 py-2.5 text-ink">{day.helpful}</td>
                        <td className="px-4 py-2.5 text-ink">{day.not_helpful}</td>
                        <td className="px-4 py-2.5 text-ink">{day.issue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h2 className="font-display text-lg font-[460] text-ink">Recent issues</h2>
            {analytics.recent_issues.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No issues have been reported.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {analytics.recent_issues.map((issue, index) => (
                  <li
                    key={`${issue.created_at}-${index}`}
                    className="rounded-xl border border-line bg-surface p-4 shadow-soft"
                  >
                    <p className="text-sm font-medium text-ink">{issue.question}</p>
                    {issue.message ? (
                      <p className="mt-1 text-sm text-muted">{issue.message}</p>
                    ) : null}
                    <p className="mt-2 text-xs text-faint">
                      Reported: <Timestamp value={issue.created_at} />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
