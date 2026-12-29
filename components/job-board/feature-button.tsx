"use client";
import { AlertCircle, LoaderCircle, Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_MAX_CENTS, FEATURED_STEP_CENTS, priceLabel } from "@/lib/job-board/featured-terms";
import { BOOST_SAVING_CENTS, boostPriceCents } from "@/lib/job-board/boost-terms";
import { UPGRADES } from "@/lib/job-board/upgrade-terms";
import { LIFT_DAYS, type Lift } from "@/lib/job-board/featured-lift-terms";
import { flush, track } from "@/lib/analytics/client";

// feature_offer_view counts once per listing and offer per page, however often the poster opens and closes it.
const offersSeen = new Set<string>();
export function trackOfferView(jobId: string, renew: boolean) {
  const key = `${renew ? "renew" : "feature"}:${jobId}`;
  if (offersSeen.has(key)) return;
  offersSeen.add(key);
  track("feature_offer_view", { jobId, renew });
}
function useOfferView(jobId: string, renew: boolean) {
  useEffect(() => trackOfferView(jobId, renew), [jobId, renew]);
}
/** The checkout button was pressed. Sent now: a successful checkout leaves the page right after. */
export function trackOfferClick(jobId: string, renew: boolean, boost?: boolean, inbox?: boolean, onForm?: boolean) {
  track("feature_offer_click", { jobId, renew, ...(boost === undefined ? {} : { boost }), ...(inbox === undefined ? {} : { inbox }), ...(onForm ? { onForm } : {}) });
  void flush();
}

/**
 * For a listing that sends creators to the brand's own page: move applications to the poster's inbox (quick apply) when
 * the feature is paid. Ticked by default (owner decision 2026-12-21): clicks to another site can't be counted, so a
 * featured brand couldn't see what it got. Unticking keeps the listing as it is.
 */
function InboxSwitch({ email, checked, onChange }: { email: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label data-inbox-switch className={`mb-4 flex cursor-pointer gap-3 rounded-[10px] border p-3.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${checked ? "border-ink bg-surface" : "border-field-line bg-surface"}`}>
    <input type="checkbox" className="mt-1 size-4 shrink-0 accent-ink" checked={checked} onChange={event => onChange(event.target.checked)} />
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-semibold text-warm-gray-900">Collect applications in your inbox</span>
      <span className="mt-0.5 block text-[13px] text-warm-gray-600 [overflow-wrap:anywhere]">Creators apply with their ugc.community profile, and each application is emailed to <span className="font-medium text-warm-gray-900">{email}</span>, so you can count every one. Your own application page stays on the listing as a second option.</span>
    </span>
  </label>;
}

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

/** Boost (recommended) or Featured alone. Native radios, so arrow keys and screen readers work as usual. */
function PackagePicker({ boost, total, onChange }: { boost: boolean; total: number | null; onChange: (boost: boolean) => void }) {
  const options = [
    { value: true, name: "Boost", badge: "Best value", cents: total === null ? null : boostPriceCents(total),
      note: `Featured for ${FEATURED_DAYS} days, plus a highlighted row and a bump back to the top every ${UPGRADES.bump.everyDays} days for ${UPGRADES.bump.days} days. ${priceLabel(BOOST_SAVING_CENTS)} less than the add-ons on their own.` },
    { value: false, name: "Featured", badge: "", cents: total,
      note: `Pinned at the top of the feed for ${FEATURED_DAYS} days and first in the Monday jobs email.` },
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
// One feature pins one listing at the top of the feed (owner decision 2026-12-09: no extra spots since the rails went).
/** `inboxEmail`: set for a link-only listing, the address its applications move to if the inbox switch stays on. */
/** `defaultBoost`: false where the button that opened this quoted the Featured price. */
export function FeatureButton({ jobId, title, inboxEmail, defaultBoost = true, className = "" }: { jobId: string; title?: string; inboxEmail?: string | null; defaultBoost?: boolean; className?: string }) {
  const [state, setState] = useState<"idle" | "loading">("idle"), [error, setError] = useState("");
  const [cents, setCents] = useState<number | null>(null);
  const [lift, setLift] = useState<Lift>(null);
  // Boost is the default unless the poster came for Featured: it's the package we recommend.
  const [boost, setBoost] = useState(defaultBoost);
  const [inbox, setInbox] = useState(true);
  const switchInbox = Boolean(inboxEmail) && inbox;
  useOfferView(jobId, false);
  useEffect(() => {
    let live = true;
    fetch("/api/job-board/featured", { cache: "no-store" }).then(response => response.ok ? response.json() : null)
      .then((price: { cents?: number; lift?: Lift } | null) => {
        if (!live || typeof price?.cents !== "number") return;
        setCents(price.cents);
        if (price.lift && typeof price.lift.times === "number") setLift(price.lift);
      }).catch(() => {});
    return () => { live = false; };
  }, []);
  const total = cents;
  const charge = total === null ? null : boost ? boostPriceCents(total) : total;
  async function start() {
    setState("loading"); setError("");
    trackOfferClick(jobId, false, boost, inboxEmail ? switchInbox : undefined);
    try {
      const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, boost, inbox: switchInbox }) });
      const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not start checkout. Please try again.");
      window.location.assign(result.url);
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Could not start checkout. Please try again."); }
  }
  return <div className={className}>
    {title && <>
      <h3 className="mb-1.5 text-lg font-semibold [overflow-wrap:anywhere]">Feature “{title}”</h3>
      <p className="mb-4 text-sm text-warm-gray-600">Pinned at the very top of the homepage feed for {FEATURED_DAYS} days, marked Featured, and listed first in the Monday jobs email.</p>
    </>}
    {lift && <p data-featured-lift className="mb-4 rounded-[10px] bg-peach-100 px-3.5 py-2.5 text-[13px] text-warm-gray-700"><span className="font-mono font-semibold text-warm-gray-900">{lift.times}×</span> the {lift.metric} of a standard listing, per day live: Featured listings over the last {LIFT_DAYS} days.</p>}
    <PackagePicker boost={boost} total={total} onChange={setBoost} />
    {inboxEmail && <InboxSwitch email={inboxEmail} checked={inbox} onChange={setInbox} />}
    {cents !== null && <Ladder cents={cents} />}
    <button type="button" onClick={start} aria-disabled={state === "loading"} disabled={state === "loading"}
      className={`primary-action inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold ${state === "loading" ? "cursor-progress opacity-85" : ""}`}>
      {state === "loading" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Opening checkout…</> : <>{boost ? "Check out Boost" : "Check out"}{charge !== null && <> · <span className="font-mono">{priceLabel(charge)}</span></>}</>}
    </button>
    {error ? <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{error}</p>
      : <p className="mt-2.5 text-xs text-warm-gray-600">The price rises as the top of the feed fills up. Today’s price is locked when you check out. Not approved? You’re refunded in full.</p>}
  </div>;
}

/**
 * Opens a Featured checkout for a listing that was just posted. It never charges more than `maxCents`, the price the
 * button showed: if the price went up meanwhile, it returns the new one instead. Stripe sends them back to /post-job.
 */
export async function openFeaturedCheckout(jobId: string, maxCents: number): Promise<{ url?: string; error?: string; cents?: number; full?: boolean }> {
  const failed = "Checkout couldn’t open.";
  try {
    const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, boost: false, inbox: false, maxCents, returnTo: "post-job" }) });
    const result = await response.json().catch(() => ({})) as { url?: string; error?: string; cents?: number; full?: boolean };
    return response.ok && result.url ? { url: result.url } : { error: result.error || failed, cents: result.cents, full: result.full };
  } catch { return { error: failed }; }
}

/** One button straight to a Featured checkout, for a brand that chose Featured on the job form and hasn't paid yet. */
export function FeatureNow({ jobId, cents }: { jobId: string; cents: number }) {
  const [price, setPrice] = useState(cents), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useOfferView(jobId, false);
  useEffect(() => {
    // Back from Stripe can restore the page with the button still busy.
    const restored = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  async function start() {
    setBusy(true); setError("");
    trackOfferClick(jobId, false, false);
    const checkout = await openFeaturedCheckout(jobId, price);
    if (checkout.url) { window.location.assign(checkout.url); return; }
    setBusy(false); setError(checkout.error || "");
    if (checkout.cents) setPrice(checkout.cents);
  }
  return <>
    <button type="button" data-testid="feature-now" onClick={start} disabled={busy} className={`primary-action inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold ${busy ? "cursor-progress opacity-85" : ""}`}>
      {busy ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Opening checkout…</> : <>Feature it for {priceLabel(price)}</>}
    </button>
    {error ? <p role="alert" className="mt-2.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]">{error}</p> : <p className="mt-2.5 text-xs text-warm-gray-600">One payment. It doesn’t renew by itself.</p>}
  </>;
}

type RenewQuote = { cents: number; keepsPrice: boolean; holding: boolean; spotFree: boolean; featuredUntil: string | null; inboxEmail?: string | null };
const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/**
 * Renews a featured listing for FEATURED_DAYS more, from where its feature ends. The price is the listing's own (kept
 * while the feature runs and for a week after) or today's; the server quotes it and charges that.
 */
export function RenewButton({ jobId, title, className = "" }: { jobId: string; title?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "loading">("idle"), [error, setError] = useState("");
  const [quote, setQuote] = useState<RenewQuote | null>(null);
  const [inbox, setInbox] = useState(true);
  const inboxEmail = quote?.inboxEmail || null, switchInbox = Boolean(inboxEmail) && inbox;
  useOfferView(jobId, true);
  useEffect(() => {
    let live = true;
    fetch(`/api/job-board/featured?renew=${encodeURIComponent(jobId)}`, { cache: "no-store" })
      .then(async response => { const body = await response.json().catch(() => ({})); if (!live) return; if (response.ok && typeof body.cents === "number") setQuote(body); else if (body.error) setError(body.error); })
      .catch(() => {});
    return () => { live = false; };
  }, [jobId]);
  async function start() {
    setState("loading"); setError("");
    trackOfferClick(jobId, true, undefined, inboxEmail ? switchInbox : undefined);
    try {
      const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, mode: "renew", inbox: switchInbox }) });
      const result = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not start checkout. Please try again.");
      window.location.assign(result.url);
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Could not start checkout. Please try again."); }
  }
  const full = quote ? !quote.spotFree : false;
  return <div className={className}>
    {title && <h3 className="mb-1.5 text-lg font-semibold [overflow-wrap:anywhere]">Keep “{title}” featured</h3>}
    <p className="mb-4 text-sm text-warm-gray-600">{quote?.holding && quote.featuredUntil
      ? <>{FEATURED_DAYS} more days at the top of the feed and first in the Monday jobs email, starting {shortDay(quote.featuredUntil)} when the current feature ends. Your listing stays open at least that long.</>
      : <>{FEATURED_DAYS} more days at the top of the feed and first in the Monday jobs email, starting now. Your listing stays open at least that long.</>}</p>
    {inboxEmail && <InboxSwitch email={inboxEmail} checked={inbox} onChange={setInbox} />}
    <button type="button" onClick={start} aria-disabled={state === "loading" || full} disabled={state === "loading" || full}
      className={`primary-action inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] px-[18px] py-2 text-[15px] font-semibold disabled:opacity-60 ${state === "loading" ? "cursor-progress opacity-85" : ""}`}>
      {state === "loading" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Opening checkout…</> : <>Renew for {FEATURED_DAYS} days{quote && <> · <span className="font-mono">{priceLabel(quote.cents)}</span></>}</>}
    </button>
    {error ? <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{error}</p>
      : <p className="mt-2.5 text-xs text-warm-gray-600">{full ? "All featured places are taken. One opens when a feature ends." : quote?.keepsPrice ? "You keep the price you paid, whatever new listings pay today." : "Today’s price is locked when you check out."}</p>}
  </div>;
}
