"use client";
import { AlertCircle, LoaderCircle, Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_MAX_CENTS, FEATURED_STEP_CENTS, priceLabel } from "@/lib/job-board/featured-terms";
import { BOOST_SAVING_CENTS, boostPriceCents } from "@/lib/job-board/boost-terms";
import { UPGRADES } from "@/lib/job-board/upgrade-terms";
import { LIFT_DAYS, type Lift } from "@/lib/job-board/featured-lift-terms";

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

/** Boost (recommended) or Featured alone. Native radios, so arrow keys and screen readers work as usual. */
function PackagePicker({ boost, total, onChange }: { boost: boolean; total: number | null; onChange: (boost: boolean) => void }) {
  const options = [
    { value: true, name: "Boost", badge: "Best value", cents: total === null ? null : boostPriceCents(total),
      note: `Featured for ${FEATURED_DAYS} days, plus a highlighted row and a bump back to the top every ${UPGRADES.bump.everyDays} days for ${UPGRADES.bump.days} days. ${priceLabel(BOOST_SAVING_CENTS)} less than the add-ons on their own.` },
    { value: false, name: "Featured", badge: "", cents: total,
      note: `Top of the feed for ${FEATURED_DAYS} days and first in the Monday jobs email.` },
  ];
  return <fieldset className="mb-4">
    <legend className="sr-only">Choose a package</legend>
    <div className="flex flex-col gap-2">
      {options.map(option => <label key={option.name} className={`flex cursor-pointer gap-3 rounded-[10px] border p-3.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${boost === option.value ? "border-ink bg-surface" : "border-field-line bg-surface hover:bg-peach-100"}`}>
        <input type="radio" name="feature-package" className="mt-1 size-4 shrink-0 accent-ink" checked={boost === option.value} onChange={() => onChange(option.value)} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex items-center gap-2 text-[15px] font-semibold text-warm-gray-900">{option.name}{option.badge && <span className="inline-flex h-5 items-center rounded-full bg-[#FFF4E0] px-2 text-[11px] font-medium text-[#8A4B00] dark:bg-[#2E2410] dark:text-[#FCD34D]">{option.badge}</span>}</span>
            {option.cents !== null && <span className="font-mono text-sm text-warm-gray-900">{priceLabel(option.cents)}</span>}
          </span>
          <span className="mt-0.5 block text-[13px] text-warm-gray-600">{option.note}</span>
        </span>
      </label>)}
    </div>
  </fieldset>;
}

// Sends the owner to Stripe Checkout for the featured-listing upgrade. The
// price is dynamic, so it is read live; checkout charges the server's price.
export function FeatureButton({ jobId, title, className = "", mode = "feature" }: { jobId: string; title?: string; className?: string; mode?: "feature" | "add" }) {
  const add = mode === "add";
  const [state, setState] = useState<"idle" | "loading">("idle"), [error, setError] = useState("");
  const [cents, setCents] = useState<number | null>(null), [each, setEach] = useState<number[]>([]), [spots, setSpots] = useState(1);
  const [lift, setLift] = useState<Lift>(null);
  // Boost is the default: it's the package we recommend. Adding spots to a live feature is always Featured alone.
  const [boostPicked, setBoost] = useState(true), boost = !add && boostPicked;
  useEffect(() => {
    let live = true;
    fetch("/api/job-board/featured", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then((price: { cents?: number; each?: number[]; lift?: Lift } | null) => {
        if (!live || typeof price?.cents !== "number") return;
        setCents(price.cents);
        if (price.lift && typeof price.lift.times === "number") setLift(price.lift);
        if (Array.isArray(price.each)) setEach(price.each.filter(value => typeof value === "number"));
      }).catch(() => {});
    return () => { live = false; };
  }, []);
  const max = Math.max(1, each.length), count = Math.min(spots, max);
  // Each extra spot costs its own step on the ladder; the server charges the same sum.
  const total = each.length ? each.slice(0, count).reduce((sum, value) => sum + value, 0) : cents;
  const charge = total === null ? null : boost ? boostPriceCents(total) : total;
  async function start() {
    setState("loading"); setError("");
    try {
      const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, spots: count, mode, boost }) });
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
    {!add && lift && <p data-featured-lift className="mb-4 rounded-[10px] bg-peach-100 px-3.5 py-2.5 text-[13px] text-warm-gray-700"><span className="font-mono font-semibold text-warm-gray-900">{lift.times}×</span> the {lift.metric} of a standard listing, per day live: Featured listings over the last {LIFT_DAYS} days.</p>}
    {!add && <PackagePicker boost={boost} total={total} onChange={setBoost} />}
    {cents !== null && <Ladder cents={cents} />}
    {(each.length > 1 || add) && <SpotPicker spots={count} max={max} onChange={next => setSpots(Math.max(1, Math.min(max, next)))} />}
    <button type="button" onClick={start} aria-disabled={state === "loading"} disabled={state === "loading"}
      className={`primary-action inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold ${state === "loading" ? "cursor-progress opacity-85" : ""}`}>
      {state === "loading" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Opening checkout…</> : <>{add ? `Add ${count} ${count === 1 ? "spot" : "spots"}` : `${boost ? "Check out Boost" : "Check out"}${count > 1 ? ` · ${count} spots` : ""}`}{charge !== null && <> · <span className="font-mono">{priceLabel(charge)}</span></>}</>}
    </button>
    {error ? <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{error}</p>
      : <p className="mt-2.5 text-xs text-warm-gray-600">The featured price rises as spots fill up. Today’s price is locked when you check out. Not approved? You’re refunded in full.</p>}
  </div>;
}
