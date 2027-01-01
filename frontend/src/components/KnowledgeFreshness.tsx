import { useEffect, useState } from "react";

import { getHealth } from "../services/api";
import { formatRelative, formatUtc } from "../utils/format";
import type { HealthResponse } from "../types";

/**
 * Subtle, real freshness indicator for the footer, from GET /api/health.
 * Shows nothing when the health endpoint cannot be reached — never a fake
 * or guessed sync time.
 */
export function KnowledgeFreshness() {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((result) => {
        if (!cancelled) setHealth(result);
      })
      .catch(() => {
        // Health is best-effort decoration; failures are silently not shown.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!health) return null;

  if (health.status !== "ok" || health.database === "down") {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />
        <span>Knowledge base sync status is currently unavailable from the server.</span>
      </p>
    );
  }

  const lastSync = formatUtc(health.last_successful_sync_at);
  const relative = formatRelative(health.last_successful_sync_at);
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted">
      <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ok" />
      </span>
      <span>
        {lastSync
          ? `Last successful knowledge sync: ${lastSync}${relative ? ` (${relative})` : ""}.`
          : "No knowledge sync has completed yet."}
      </span>
    </p>
  );
}
