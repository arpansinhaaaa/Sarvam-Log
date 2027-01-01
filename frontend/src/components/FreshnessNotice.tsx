import { useEffect, useState } from "react";

import { Timestamp } from "./Timestamp";
import { getHealth } from "../services/api";
import type { HealthResponse } from "../types";

/**
 * Honest freshness warning: when core sources are failed or stale, answers and
 * updates may not reflect the latest public documentation. Shown only when the
 * health endpoint reports a problem; never invents a status.
 */
export function FreshnessNotice() {
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((result) => {
        if (!cancelled) setHealth(result);
      })
      .catch(() => {
        // Best-effort: the notice simply stays hidden when health is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!health) return null;
  const failed = health.sources_failed ?? 0;
  const stale = health.sources_stale ?? 0;
  if (failed === 0 && stale === 0) return null;

  return (
    <div
      role="status"
      className="mb-6 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm text-warn"
    >
      <p className="font-medium">
        Some indexed sources are not current: {failed} failed, {stale} stale of{" "}
        {health.sources_active} enabled.
      </p>
      <p className="mt-1 text-xs leading-relaxed">
        Answers and updates may not reflect the latest public documentation.
        {health.last_successful_sync_at ? (
          <>
            {" "}
            Last successful sync: <Timestamp value={health.last_successful_sync_at} relative />.
          </>
        ) : (
          " No knowledge sync has completed yet."
        )}
      </p>
    </div>
  );
}
