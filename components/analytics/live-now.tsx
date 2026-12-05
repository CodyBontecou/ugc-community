"use client";
import { useEffect, useState } from "react";
import type { LiveVisitors } from "@/lib/analytics/live";
import { LIVE_WINDOW_MINUTES } from "@/lib/analytics/live";

const REFRESH_MS = 30_000;
const time = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Puerto_Rico", dateStyle: "medium", timeStyle: "short" });

/** Visitors on the site right now, refreshed every 30 seconds while this tab is visible. */
export function LiveNow({ initial }: { initial: LiveVisitors | null }) {
  const [live, setLive] = useState(initial);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = async () => {
      try {
        const response = await fetch("/api/analytics/live", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        setLive(await response.json()); setStale(false);
      } catch { setStale(true); }
    };
    const start = () => { clearInterval(timer); if (document.visibilityState === "visible") { void refresh(); timer = setInterval(refresh, REFRESH_MS); } };
    timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", start);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", start); };
  }, []);
  return <section aria-labelledby="live-now" className="rounded-2xl border border-warm-gray-200 bg-surface p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 id="live-now" className="flex items-center gap-2 text-sm text-warm-gray-600"><span aria-hidden className={`inline-block size-2 rounded-full ${live?.active ? "bg-green-500" : "bg-warm-gray-300"}`} />Live now</h2>
        <p className="mt-3 text-4xl font-semibold tabular-nums" aria-live="polite">{live ? live.active : "—"}</p>
        <p className="mt-1 text-xs text-warm-gray-500">{live ? `${live.last30} in the last 30 minutes` : "Live counts are unavailable"}</p>
      </div>
      {live && live.pages.length > 0 && <ul className="min-w-48 space-y-1 text-sm">{live.pages.map(page => <li key={page.path} className="flex justify-between gap-4"><span className="truncate">{page.path}</span><span className="tabular-nums text-warm-gray-600">{page.sessions}</span></li>)}</ul>}
    </div>
    <p className="mt-4 text-xs text-warm-gray-500">Visitors who allow analytics and were active in the last {LIVE_WINDOW_MINUTES} minutes. Updates every 30 seconds.{live?.lastEventAt ? ` Last event ${time(live.lastEventAt)}.` : " No events recorded yet."}{stale ? " Couldn't refresh; showing the last count." : ""} Cloudflare Web Analytics counts all visitors, a few minutes behind.</p>
  </section>;
}
