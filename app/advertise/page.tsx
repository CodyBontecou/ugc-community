import type { Metadata } from "next";
import { Check } from "lucide-react";
import { FormPage } from "@/components/showcase/page-shell";
import { boardBindings } from "@/lib/job-board/bindings";
import { currentFeaturedPrice } from "@/lib/job-board/featured";
import { featuredLift, LIFT_DAYS } from "@/lib/job-board/featured-lift";
import { BOOST_EXTRAS_CENTS, BOOST_SAVING_CENTS } from "@/lib/job-board/boost-terms";
import { FEATURED_BASE_CENTS, FEATURED_DAYS, FEATURED_MAX_CENTS, FEATURED_SPOTS, FEATURED_STEP_CENTS, priceLabel, spotsLeft } from "@/lib/job-board/featured-terms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Advertise on ugc.community — Featured UGC jobs",
  description: `Pin your UGC job at the top of the ugc.community feed for ${FEATURED_DAYS} days. ${FEATURED_SPOTS} places, from ${priceLabel(FEATURED_BASE_CENTS)}.`,
  alternates: { canonical: "/advertise" },
};

/** Featured pricing: the demand ladder from lib/job-board/featured-terms.ts and the places left at the top of the feed. */
export default async function AdvertisePage() {
  const db = await boardBindings().then(b => b.JOB_BOARD).catch(() => null);
  const [price, lift] = db ? await Promise.all([currentFeaturedPrice(db).catch(() => null), featuredLift(db)]) : [null, null];
  const held = price?.activeFeatured ?? 0, left = spotsLeft(held);
  const ladder = Array.from({ length: 9 }, (_, i) => FEATURED_BASE_CENTS + i * FEATURED_STEP_CENTS).filter(c => c <= FEATURED_MAX_CENTS);
  const perks = [
    `Pinned at the very top of the homepage feed and /jobs for ${FEATURED_DAYS} days: the first thing visitors see`,
    "Featured badge, and first in the Monday email to creators",
    "Your listing’s views and apply clicks, live on its page",
    "Reviewed like every job. Refunded in full if we reject it",
  ];
  return <FormPage>
    <main className="mx-auto max-w-[960px] px-4 pt-8 sm:px-6 sm:pt-12">
      <div className="text-center">
        <p className="mb-4 inline-flex h-7 items-center gap-2 rounded-full border border-field-line bg-surface px-3 font-mono text-[13px] text-warm-gray-700"><span aria-hidden="true" className="size-2 rounded-full sunset-fill" />{Math.min(held, FEATURED_SPOTS)} of {FEATURED_SPOTS} featured places taken</p>
        <h1 className="mx-auto max-w-[680px] text-[clamp(2.25rem,5.5vw,3.5rem)] leading-[1.04] tracking-[-0.045em]">Put your job <span className="gradient-text">in front of every creator</span></h1>
        <p className="mx-auto mt-4 max-w-[560px] text-base text-warm-gray-600 sm:text-lg">Posting stays free. Featuring a job pins it at the very top of the feed, where every visitor lands, for {FEATURED_DAYS} days.</p>
        {/* Shown only once there's enough data to stand behind it (lib/job-board/featured-lift.ts). */}
        {lift && <p data-featured-lift className="mx-auto mt-6 flex max-w-[560px] flex-col items-center gap-1 rounded-[14px] border border-field-line bg-surface px-5 py-4 sm:flex-row sm:gap-4 sm:text-left">
          <span className="font-mono text-4xl font-semibold tracking-[-0.03em] tabular-nums">{lift.times}×</span>
          <span className="text-[15px] text-warm-gray-700">the {lift.metric} of a standard listing, per day live. Featured listings on ugc.community, last {LIFT_DAYS} days.</span>
        </p>}
      </div>

      <div className="mt-12 grid gap-5 md:grid-cols-[1.1fr_1fr]">
        <section aria-labelledby="price-heading" className="sunset-ring rounded-[18px] bg-surface p-6 shadow-warm sm:p-8">
          <h2 id="price-heading" className="text-[15px] font-semibold text-warm-gray-600">Featured job · {FEATURED_DAYS} days</h2>
          <p className="mt-2 font-mono text-5xl font-semibold tracking-[-0.03em] tabular-nums">{price ? priceLabel(price.cents) : `from ${priceLabel(FEATURED_BASE_CENTS)}`}</p>
          <p className="mt-1 text-sm text-warm-gray-600">{left ? `Today’s price. ${left} ${left === 1 ? "place" : "places"} left at the top.` : "All featured places are taken. One opens when a feature ends."}</p>
          <p className="mt-4 rounded-[10px] border border-field-line px-3.5 py-3 text-sm text-warm-gray-700"><span className="font-semibold text-warm-gray-900">Boost</span> adds a highlighted row and a bump back to the top every week for 30 days, for <span className="font-mono">{priceLabel(BOOST_EXTRAS_CENTS)}</span> more ({priceLabel(BOOST_SAVING_CENTS)} less than buying them separately). Choose it at checkout.</p>
          <ul className="mt-6 flex flex-col gap-2.5">{perks.map(perk => <li key={perk} className="flex gap-2.5 text-[15px]"><Check size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[#1F9D55]" />{perk}</li>)}</ul>
          <div className="mt-7 flex flex-wrap gap-2">
            <a href="/post-job" className="primary-action inline-flex min-h-12 flex-auto items-center justify-center rounded-[10px] px-4 py-2 text-center text-[15px] leading-snug font-semibold">Post a job, then feature it</a>
            <a href="/dashboard/postings" className="inline-flex min-h-12 flex-auto items-center justify-center rounded-[10px] border border-field-line bg-surface px-4 py-2 text-center text-[15px] leading-snug font-medium hover:bg-peach-100">Feature a posted job</a>
          </div>
        </section>
        <section aria-labelledby="ladder-heading" className="rounded-[18px] border border-field-line bg-surface p-6 sm:p-8">
          <h2 id="ladder-heading" className="text-[15px] font-semibold">The price follows demand</h2>
          <p className="mt-1 text-sm text-warm-gray-600">It starts at {priceLabel(FEATURED_BASE_CENTS)} and rises {priceLabel(FEATURED_STEP_CENTS)} for each job already featured, up to {priceLabel(FEATURED_MAX_CENTS)}. At most {FEATURED_SPOTS} jobs are pinned at once, so the top of the feed stays short. Your checkout locks the price it opened at.</p>
          <ol className="mt-5 flex flex-col gap-1.5">{ladder.map((cents, i) => {
            const now = price ? Math.min(held, ladder.length - 1) === i : false;
            return <li key={cents} className={`flex items-center justify-between rounded-[8px] px-3 py-2 text-sm ${now ? "bg-ink font-semibold text-on-ink" : "text-warm-gray-700"}`}>
              <span>{i === ladder.length - 1 ? `${i}+ featured` : `${i} featured`}{now ? " · now" : ""}</span><span className="font-mono tabular-nums">{priceLabel(cents)}</span>
            </li>;
          })}</ol>
        </section>
      </div>

      <section id="sponsor" aria-labelledby="sponsor-heading" className="mt-5 scroll-mt-24 rounded-[18px] border-[1.5px] border-dashed border-field-line-strong p-6 text-center sm:p-8">
        <h2 id="sponsor-heading" className="text-xl tracking-[-0.02em]">Selling to creators?</h2>
        <p className="mx-auto mt-1.5 max-w-[520px] text-[15px] text-warm-gray-600">Make tools or services for UGC creators? Tell us what you make and we’ll reply with ways to reach them.</p>
        <a href="/contact" className="mt-5 inline-flex h-11 items-center rounded-[10px] border border-ink px-5 text-[15px] font-semibold hover:bg-peach-100">Get in touch</a>
      </section>
    </main>
  </FormPage>;
}
