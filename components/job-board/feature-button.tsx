"use client";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_MAX_CENTS, FEATURED_STEP_CENTS, priceLabel } from "@/lib/job-board/featured-terms";

const STEPS = Math.round((FEATURED_MAX_CENTS - FEATURED_BASE_CENTS) / FEATURED_STEP_CENTS) + 1;

/** The price ladder: steps already climbed, today's price, and what's left to the cap. */
function Ladder({ cents }: { cents: number }) {
  const current = Math.min(STEPS - 1, Math.max(0, Math.round((cents - FEATURED_BASE_CENTS) / FEATURED_STEP_CENTS)));
  return <>
    <div aria-hidden="true" className="mb-2 flex h-[72px] items-end gap-1.5">
      {Array.from({ length: STEPS }, (_, index) => <span key={index} style={{ height: `${Math.round(33 + 67 * index / (STEPS - 1))}%` }}
        className={`flex-1 rounded-t-[4px] ${index < current ? "bg-[#FFD0B8] dark:bg-[#5A3A30]" : index === current ? "bg-[linear-gradient(120deg,#FFC65C,#FF6B95)]" : "bg-[#F4EFEC] dark:bg-[#2A2422]"}`} />)}
    </div>
    <p className="mb-4 flex justify-between font-mono text-xs text-warm-gray-600">
      <span>{priceLabel(FEATURED_BASE_CENTS)}</span><span className="text-warm-gray-900">today {priceLabel(cents)}</span><span>up to {priceLabel(FEATURED_MAX_CENTS)}</span>
    </p>
  </>;
}

// Sends the owner to Stripe Checkout for the featured-listing upgrade. The
// price is dynamic, so it is read live; checkout charges the server's price.
export function FeatureButton({ jobId, title, className = "" }: { jobId: string; title?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "loading">("idle"), [error, setError] = useState("");
  const [cents, setCents] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/job-board/featured", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then((price: { cents?: number } | null) => { if (live && typeof price?.cents === "number") setCents(price.cents); }).catch(() => {});
    return () => { live = false; };
  }, []);
  async function start() {
    setState("loading"); setError("");
    try {
      const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
      const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not start checkout. Please try again.");
      window.location.assign(result.url);
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Could not start checkout. Please try again."); }
  }
  return <div className={className}>
    {title && <>
      <h3 className="mb-1.5 text-lg font-semibold [overflow-wrap:anywhere]">Feature “{title}”</h3>
      <p className="mb-4 text-sm text-warm-gray-600">Top of the job feed for {FEATURED_DAYS} days, marked Featured, and listed first in the Monday jobs email.</p>
    </>}
    {cents !== null && <Ladder cents={cents} />}
    <button type="button" onClick={start} aria-disabled={state === "loading"} disabled={state === "loading"}
      className={`primary-action inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold ${state === "loading" ? "cursor-progress opacity-85" : ""}`}>
      {state === "loading" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Opening checkout…</> : <>Check out{cents !== null && <> · <span className="font-mono">{priceLabel(cents)}</span></>}</>}
    </button>
    {error ? <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{error}</p>
      : <p className="mt-2.5 text-xs text-warm-gray-600">Price rises as featured spots fill up. Today’s price is locked when you check out.</p>}
  </div>;
}
