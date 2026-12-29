"use client";
import Link from "next/link";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FEATURED_DAYS, FEATURED_SPOTS, priceLabel } from "@/lib/job-board/featured-terms";
import { featuredOfferPath, OFFER_STRIP_COOKIE, OFFER_STRIP_DAYS, renewedUntil, type ListingOffer, type OfferReason, type OfferRow } from "@/lib/job-board/listing-offer-terms";
import { CompanyLogo } from "./company-logo";
import { FeatureButton, RenewButton, trackOfferView } from "./feature-button";

const primary = "primary-action inline-flex min-h-11 items-center justify-center rounded-[8px] px-[18px] py-2 text-center text-[15px] font-medium";
const count = (n: number) => new Intl.NumberFormat("en-US").format(n);
const day = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
const views = (n: number) => `${count(n)} feed ${n === 1 ? "view" : "views"}`;

/** Counts the offer as seen once half of it has been on screen, not when the page loads. */
function useOfferSeen(jobId: string, renew: boolean) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      trackOfferView(jobId, renew);
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [jobId, renew]);
  return ref;
}

function FeedPreview({ rows }: { rows: OfferRow[] }) {
  return <div className="min-w-0 max-lg:order-1">
    <p className="mb-2 text-xs text-warm-gray-600">How it would look in the feed</p>
    <ul className="overflow-hidden rounded-[10px] border border-field-line">{rows.map((job, index) => <li key={job.id} className={`flex items-center gap-3 border-field-line px-3.5 py-3 [&:not(:last-child)]:border-b ${index ? "bg-warm-white" : "bg-butter-soft"}`}>
      <CompanyLogo company={job.company} file={job.logo} size={36} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 flex-col items-start gap-x-2 gap-y-0.5 sm:flex-row sm:items-center">
          {!index && <span className="shrink-0 rounded-[4px] bg-butter px-1.5 py-0.5 text-[9px] font-bold leading-[1.5] tracking-[0.04em] text-amber-deep sm:order-last">FEATURED</span>}
          <span className="max-w-full truncate text-sm font-semibold text-warm-gray-900">{job.title}</span>
        </span>
        <span className="truncate text-xs text-warm-gray-600">{job.company}{job.deliverables && ` · ${job.deliverables}`}</span>
      </span>
      <span className="shrink-0 text-[15px] font-semibold text-warm-gray-900">{job.pay}{job.unit && <span className="text-[11px] font-normal text-warm-gray-600 max-sm:hidden">/video</span>}</span>
    </li>)}</ul>
  </div>;
}

/**
 * The Featured offer on a live listing's report, under the chart that shows its feed views. `open` is the link that
 * brought them here: "boost" from the results and renewal emails (offer=1), "featured" from buttons that quote the
 * Featured price, so that price is what's selected.
 */
export function ListingOfferCard({ offer, now, reason, comparison, days, open }: {
  offer: ListingOffer; now: string; reason: OfferReason; comparison: { featured: number; before: number } | null; days: number; open?: "boost" | "featured";
}) {
  const renew = offer.kind === "renew", panel = useRef<HTMLDivElement>(null);
  const [options, setOptions] = useState(Boolean(open) && !offer.full), pressed = useRef(false);
  const ref = useOfferSeen(offer.jobId, renew);
  // Emails link to #listing-actions at the top of the page, from when the offer opened there.
  useEffect(() => { if (open) ref.current?.scrollIntoView({ block: "center" }); }, [open, ref]);
  useEffect(() => { if (options && pressed.current) panel.current?.focus(); }, [options]);
  const show = () => { pressed.current = true; setOptions(true); };
  const price = priceLabel(offer.cents), full = <p className="text-sm font-medium text-warm-gray-900">All {FEATURED_SPOTS} featured places are taken. One opens when a feature ends.</p>;
  const checkout = options && <div ref={panel} tabIndex={-1} role="group" aria-label={renew ? "Keep it featured" : "Feature this listing"} data-testid="listing-offer-options" className="min-w-0 outline-none">
    {renew ? <RenewButton jobId={offer.jobId} /> : <FeatureButton jobId={offer.jobId} inboxEmail={offer.inboxEmail} defaultBoost={open === "boost"} />}
  </div>;
  const box = "scroll-mt-24 rounded-[12px] border border-field-line bg-surface p-[22px]";

  if (renew) return <section ref={ref} id="feature-offer" data-testid="listing-offer" aria-labelledby="feature-offer-heading" className={`${box} grid items-center gap-x-8 gap-y-4 ${options ? "lg:grid-cols-2" : "md:grid-cols-[minmax(0,1fr)_auto]"}`}>
    <div className="min-w-0">
      <h2 id="feature-offer-heading" className="mb-1.5 text-[17px]">{offer.running ? "Featured ends" : "Featuring ended"} on {day(offer.featuredUntil!)}</h2>
      <p className="text-sm leading-relaxed text-warm-gray-600">{comparison && <>It got about {views(comparison.featured)} a day while featured, and {count(comparison.before)} a day before. </>}
        {offer.running ? "Keep it at the top" : "Put it back at the top"} until {day(renewedUntil(offer, now))}{offer.keepsPrice ? " for the price you paid" : ""}.</p>
    </div>
    {checkout || (offer.full ? full : <button type="button" data-testid="listing-offer-open" onClick={show} className={primary}>{offer.running ? "Keep it featured" : "Feature it again"} for {price}</button>)}
  </section>;

  return <section ref={ref} id="feature-offer" data-testid="listing-offer" aria-labelledby="feature-offer-heading" className={`${box} grid gap-x-10 gap-y-5 lg:grid-cols-2 ${options ? "" : "items-center"}`}>
    {/* Narrow screens show the feed preview between the heading and the text. */}
    <div className={`min-w-0 ${options ? "" : "max-lg:contents"}`}>
      <h2 id="feature-offer-heading" className="text-[17px] lg:mb-2.5">{reason?.kind === "down" ? "Move it back to the top" : "Move it to the top"}</h2>
      <div className="max-lg:order-2"><p className="text-sm leading-relaxed text-warm-gray-600">
        {reason?.kind === "down" && <>Feed views were down to {count(reason.yesterday)} yesterday, from {count(reason.best)} on {day(reason.bestDay)}. </>}
        {reason?.kind === "views" && <>It got {views(reason.views)} in the last {days} days. </>}
        Featured pins it above newer jobs for {FEATURED_DAYS} days and lists it first in the Monday jobs email.</p>
      {!options && <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2">
        {offer.full ? full : <button type="button" data-testid="listing-offer-open" onClick={show} className={`${primary} max-sm:w-full`}>Feature it for {price}</button>}
        <Link href="/advertise" className="inline-flex min-h-11 items-center text-sm text-warm-gray-900 underline decoration-field-line-strong underline-offset-4">What’s included</Link>
      </div>}
      <p className="mt-2.5 text-xs text-warm-gray-600">One payment for {FEATURED_DAYS} days. It doesn’t renew by itself.</p></div>
    </div>
    {checkout || <FeedPreview rows={offer.rows} />}
  </section>;
}

/** Beside the applicants page's title: more creators to choose from. Buying happens on the listing's report. */
export function ApplicantsOffer({ jobId, cents }: { jobId: string; cents: number }) {
  const ref = useOfferSeen(jobId, false);
  return <section ref={ref} data-testid="applicants-offer" aria-label="Feature this listing" className="rounded-[12px] border border-field-line bg-surface px-5 py-4">
    <h2 className="mb-1.5 text-[15px] font-medium">Want more creators to choose from?</h2>
    <p className="mb-3 text-[13px] text-warm-gray-600">Pin this listing to the top of the feed for {FEATURED_DAYS} days.</p>
    <Link href={featuredOfferPath(jobId)} className={`${primary} max-sm:w-full`}>Feature it for {priceLabel(cents)}</Link>
  </section>;
}

/** On the overview: the live listing with the most feed views. Dismissing hides it for OFFER_STRIP_DAYS. */
export function OfferStrip({ jobId, cents, children }: { jobId: string; cents: number; children: ReactNode }) {
  const ref = useOfferSeen(jobId, false), [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const hide = () => { document.cookie = `${OFFER_STRIP_COOKIE}=1; path=/dashboard; max-age=${OFFER_STRIP_DAYS * 86400}; samesite=lax`; setHidden(true); };
  return <section ref={ref} data-testid="offer-strip" aria-label="Feature a listing" className="relative mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[12px] border border-butter bg-butter-soft py-4 pl-5 pr-14 max-sm:pr-5">
    <div className="min-w-0 flex-[1_1_320px] max-sm:pr-9">{children}<p className="mt-1 text-[13px] text-warm-gray-700">Pin it to the top of the feed for {FEATURED_DAYS} days to reach more creators.</p></div>
    <Link href={featuredOfferPath(jobId)} className={`${primary} max-sm:w-full`}>Feature it for {priceLabel(cents)}</Link>
    <button type="button" aria-label="Hide this offer" data-testid="offer-strip-hide" onClick={hide} className="absolute right-1.5 grid size-11 place-items-center rounded-[8px] text-warm-gray-700 hover:text-warm-gray-900 max-sm:top-1.5"><X size={16} aria-hidden="true" /></button>
  </section>;
}
