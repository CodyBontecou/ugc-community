"use client";
import { AlertCircle, LoaderCircle, Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_MAX_CENTS, FEATURED_STEP_CENTS, priceLabel } from "@/lib/job-board/featured-terms";

const STEPS = Math.round((FEATURED_MAX_CENTS - FEATURED_BASE_CENTS) / FEATURED_STEP_CENTS) + 1;

/** The price ladder: steps already climbed, today's price, and what's left to the cap. */
function Ladder({ cents }: { cents: number }) {
  const current = Math.min(STEPS - 1, Math.max(0, Math.round((cents - FEATURED_BASE_CENTS) / FEATURED_STEP_CENTS)));
  return <>
    <div aria-hidden="true" className="mb-2 flex h-[72px] items-end gap-1.5">
      {Array.from({ length: STEPS }, (_, index) => <span key={index} style={{ height: `${Math.round(33 + 67 * index / (STEPS - 1))}%` }}
        className={`flex-1 rounded-t-[4px] ${index < current ? "bg-warm-gray-300" : index === current ? "sunset-fill" : "bg-warm-gray-100"}`} />)}
    </div>
    <p className="mb-4 flex justify-between font-mono text-xs text-warm-gray-600">
      <span>{priceLabel(FEATURED_BASE_CENTS)}</span><span className="text-warm-gray-900">today {priceLabel(cents)}</span><span>up to {priceLabel(FEATURED_MAX_CENTS)}</span>
    </p>
  </>;
}

/** How many rail spots to buy: one card in the rotation each. */
function SpotPicker({ spots, max, onChange }: { spots: number; max: number; onChange: (spots: number) => void }) {
  const step = "grid size-9 place-items-center rounded-[8px] border border-field-line bg-surface text-warm-gray-700 hover:bg-peach-100 disabled:opacity-40 disabled:hover:bg-surface";
  return <div className="mb-4 flex items-center justify-between gap-3">
    <div><p id="spots-label" className="text-sm font-medium">Spots in the rail</p><p className="text-xs text-warm-gray-600">One card in the rotation per spot. {max} left.</p></div>
    <div role="group" aria-labelledby="spots-label" className="flex items-center gap-2">
      <button type="button" className={step} onClick={() => onChange(spots - 1)} disabled={spots <= 1} aria-label="One spot fewer"><Minus size={16} aria-hidden="true" /></button>
      <output aria-live="polite" className="w-6 text-center font-mono text-[15px] tabular-nums">{spots}</output>
      <button type="button" className={step} onClick={() => onChange(spots + 1)} disabled={spots >= max} aria-label="One spot more"><Plus size={16} aria-hidden="true" /></button>
    </div>
  </div>;
}

// Sends the owner to Stripe Checkout for the featured-listing upgrade. The
// price is dynamic, so it is read live; checkout charges the server's price.
export function FeatureButton({ jobId, title, className = "", mode = "feature" }: { jobId: string; title?: string; className?: string; mode?: "feature" | "add" }) {
  const add = mode === "add";
  const [state, setState] = useState<"idle" | "loading">("idle"), [error, setError] = useState("");
  const [cents, setCents] = useState<number | null>(null), [each, setEach] = useState<number[]>([]), [spots, setSpots] = useState(1);
  useEffect(() => {
    let live = true;
    fetch("/api/job-board/featured", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then((price: { cents?: number; each?: number[] } | null) => {
        if (!live || typeof price?.cents !== "number") return;
        setCents(price.cents);
        if (Array.isArray(price.each)) setEach(price.each.filter(value => typeof value === "number"));
      }).catch(() => {});
    return () => { live = false; };
  }, []);
  const max = Math.max(1, each.length), count = Math.min(spots, max);
  // Each extra spot costs its own step on the ladder; the server charges the same sum.
  const total = each.length ? each.slice(0, count).reduce((sum, value) => sum + value, 0) : cents;
  async function start() {
    setState("loading"); setError("");
    try {
      const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, spots: count, mode }) });
      const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not start checkout. Please try again.");
      window.location.assign(result.url);
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Could not start checkout. Please try again."); }
  }
  return <div className={className}>
    {title && (add ? <>
      <h3 className="mb-1.5 text-lg font-semibold [overflow-wrap:anywhere]">Add spots to “{title}”</h3>
      <p className="mb-4 text-sm text-warm-gray-600">Each spot is one more card for this job in the rotating rail, for {FEATURED_DAYS} days from today. Its current feature keeps its own end date.</p>
    </> : <>
      <h3 className="mb-1.5 text-lg font-semibold [overflow-wrap:anywhere]">Feature “{title}”</h3>
      <p className="mb-4 text-sm text-warm-gray-600">Top of the job feed for {FEATURED_DAYS} days, marked Featured, and listed first in the Monday jobs email.</p>
    </>)}
    {cents !== null && <Ladder cents={cents} />}
    {(each.length > 1 || add) && <SpotPicker spots={count} max={max} onChange={next => setSpots(Math.max(1, Math.min(max, next)))} />}
    <button type="button" onClick={start} aria-disabled={state === "loading"} disabled={state === "loading"}
      className={`primary-action inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold ${state === "loading" ? "cursor-progress opacity-85" : ""}`}>
      {state === "loading" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Opening checkout…</> : <>{add ? `Add ${count} ${count === 1 ? "spot" : "spots"}` : `Check out${count > 1 ? ` ${count} spots` : ""}`}{total !== null && <> · <span className="font-mono">{priceLabel(total)}</span></>}</>}
    </button>
    {error ? <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{error}</p>
      : <p className="mt-2.5 text-xs text-warm-gray-600">Price rises as featured spots fill up. Today’s price is locked when you check out.</p>}
  </div>;
}
