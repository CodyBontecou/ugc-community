import type { CSSProperties, ReactNode } from "react";
import type { ShowcaseJob } from "@/lib/job-board/showcase";
import { brandInitial, brandSwatch, payFigure } from "@/lib/job-board/showcase-display";
import { dealSpots, RAIL_LOGO, RAIL_MARK, railFaceClass, railSlots, STRIP_PX_PER_SECOND, stripItems, type RailItem, type RailPool } from "@/lib/job-board/rail-plan";
import { companyLogoPath } from "@/lib/job-board/company-logo-path";
import { FEATURED_SPOTS, spotsLeft } from "@/lib/job-board/featured-terms";

/**
 * TrustMRR's page shell (checked against trustmrr.com at 1440x900 on 2026-12-07): no site navbar; two rails fixed to
 * the window edges, each a sixth of the width and the full height, five flipping cards per rail (the right one ends
 * with the dashed Advertise card); the page in a max-w-5xl column between them, in a monospace face. Below 1024px the
 * rails become logo strips, one above the page and one pinned to the bottom.
 *
 * Each paid (Featured) listing owns one card, tinted and lifted so it stands out; every other card is the same quiet
 * dashed "+ Advertise" card (lib/job-board/rail-plan.ts decides which card goes where). Plain markup for the public Worker.
 * lib/public-site/rail.ts flips the cards every 10 seconds from the JSON pool.
 * `data-rail-surface` marks both rails and both strips for analytics (lib/analytics/rail-impressions.ts).
 */
export type { RailItem, RailPool };

const NEUTRAL: RailItem["swatch"] = { solid: "", tint: "", tintDark: "", edge: "", edgeDark: "" };

/** The one call to advertise that fills every slot no paid listing holds: a dashed "+ Advertise" card, nothing else. */
export function railCta(open: number): RailItem {
  return { href: "/advertise", name: "Advertise", initial: "+", line: open ? `${open}/${FEATURED_SPOTS} spots left` : "All spots taken", featured: false, swatch: NEUTRAL };
}

/**
 * One rail item per spot bought: a listing with three spots gets three cards, never more. Spots are dealt round-robin
 * (every listing's first spot, then every second spot...) so one brand's cards spread out instead of bunching up.
 * `held` counts every spot taken, paid listings still in review included, so the "spots left" count matches checkout.
 */
export function railPool(featured: ShowcaseJob[], held?: number): RailPool {
  const spotsOf = (job: ShowcaseJob) => Math.max(1, Math.floor(Number(job.featured_spots)) || 1);
  const open = spotsLeft(Math.max(held ?? 0, featured.reduce((sum, job) => sum + spotsOf(job), 0)));
  const cards = featured.map((job): RailItem => {
    const pay = payFigure(job);
    return { href: `/jobs/${job.id}`, name: job.company, initial: brandInitial(job.company), logo: companyLogoPath(job.company_logo), line: `${pay.numeric ? `${pay.value}/video` : pay.value} · ${job.title}`, featured: true, swatch: brandSwatch(job.company) };
  });
  return { featured: dealSpots(cards, featured.map(spotsOf), FEATURED_SPOTS), ctas: [railCta(open)], open };
}

const tints = (swatch: RailItem["swatch"]) => ({ "--tint": swatch.tint, "--tint-dark": swatch.tintDark, "--edge": swatch.edge, "--edge-dark": swatch.edgeDark }) as CSSProperties;
const PLUS = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

/** The dashed card's content, shared by the open slots and the fixed card at the foot of the right rail. */
function OpenSlot({ line }: { line?: string }) {
  return <>{PLUS}<span data-rail-name className="text-[13px] font-medium text-warm-gray-700">Advertise</span>{line ? <span data-rail-line className="text-[12px]">{line}</span> : null}</>;
}

/** One face of a card. lib/public-site/rail.ts fills faces with the same structure. */
function Face({ item, back }: { item?: RailItem; back?: boolean }) {
  return <a href={item?.href || "#"} data-rail-face={back ? "back" : "front"} aria-hidden={back || undefined} tabIndex={back ? -1 : undefined}
    className={`${railFaceClass(item)} ${back ? "[transform:rotateY(180deg)]" : ""}`} style={item?.featured ? tints(item.swatch) : undefined}>
    {item && (item.featured ? <>
      {/* eslint-disable-next-line @next/next/no-img-element -- Our own bucket; the Worker has no image optimizer. */}
      {item.logo ? <span data-rail-initial aria-hidden="true" className={RAIL_LOGO}><img src={item.logo} alt="" width={24} height={24} loading="lazy" decoding="async" className="size-full object-contain" /></span>
        : <span data-rail-initial aria-hidden="true" className={RAIL_MARK} style={{ background: item.swatch.solid }}>{item.initial}</span>}
      <strong data-rail-name className="line-clamp-1 text-[14px] font-bold">{item.name}</strong>
      <span data-rail-line className="line-clamp-2 text-[12px] leading-[1.45] text-warm-gray-600">{item.line}</span>
    </> : <OpenSlot />)}
  </a>;
}

function Card({ item, slot }: { item: RailItem; slot: number }) {
  return <li data-rail-card={slot} className="min-h-0 flex-1 [perspective:1000px]">
    <div data-rail-inner className="relative h-full [transform-style:preserve-3d] [transition:transform_700ms_cubic-bezier(.2,.7,.2,1)] motion-reduce:[transition:none]">
      <Face item={item} /><Face back />
    </div>
  </li>;
}

/** The pool for the script. `<` is escaped so a company name can't close the script element. */
export function RailData({ pool }: { pool: RailPool }) {
  return <script type="application/json" id="rail-pool" dangerouslySetInnerHTML={{ __html: JSON.stringify({ featured: pool.featured, ctas: pool.ctas }).replace(/</g, "\\u003c") }} />;
}

/** The whole page: fixed rails, and `children` in the center column (footer included: the rails cover the edges). */
export function Shell({ pool, children }: { pool: RailPool | null; children: ReactNode }) {
  const slots = pool ? railSlots(pool) : [];
  const at = (slot: number) => slots[slot] ?? pool!.ctas[0];
  const rail = "fixed top-0 z-20 hidden h-screen w-[16.666%] flex-col gap-4 p-4 lg:flex";
  return <div data-rail={pool ? "" : undefined} className="mono-shell min-h-screen bg-warm-white text-warm-gray-900">
    {pool ? <>
      <RailData pool={pool} />
      <Strip pool={pool} label="Featured jobs" />
      <aside data-rail-surface="side" aria-label="Featured jobs" className={`${rail} left-0`}>
        <ul className="flex min-h-0 flex-1 flex-col gap-4">{[0, 1, 2, 3, 4].map(slot => <Card key={slot} slot={slot} item={at(slot)} />)}</ul>
      </aside>
      <aside data-rail-surface="side" aria-label="More featured jobs" className={`${rail} right-0`}>
        <ul className="flex min-h-0 flex-[4_1_0] flex-col gap-4">{[5, 6, 7, 8].map(slot => <Card key={slot} slot={slot} item={at(slot)} />)}</ul>
        <a href="/advertise" className="relative flex min-h-0 flex-[1_1_0] flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-field-line-strong text-warm-gray-500 hover:border-warm-gray-500 hover:text-warm-gray-900">
          <OpenSlot line={pool.ctas[0]?.line ?? ""} />
        </a>
        {/* Rotation pauses on hover and focus; this keeps a keyboard way to stop it for good. */}
        <button type="button" data-rail-toggle aria-pressed="false" className="sr-only focus:not-sr-only focus:text-[11px]">Pause rotation</button>
      </aside>
    </> : null}
    <main className="pb-[72px] pt-14 lg:mx-[16.666%] lg:pb-0 lg:pt-0">{children}</main>
    {pool ? <Strip pool={pool} label="More featured jobs" bottom /> : null}
  </div>;
}

/** Narrow screens: a scrolling strip of logo chips, at the top and pinned at the bottom, like TrustMRR's phone layout. */
function Strip({ pool, label, bottom }: { pool: RailPool; label: string; bottom?: boolean }) {
  const items = stripItems(pool, bottom);
  const duration = { animationDuration: `${Math.round(items.length * 128 / STRIP_PX_PER_SECOND)}s` };
  // Only the paid chips and the first "+ Advertise" are read out and tabbable: the other Advertise chips and the copy
  // that closes the loop are decoration.
  const firstCta = items.findIndex(item => !item.featured);
  const chips = (copy?: boolean) => items.map((item, i) => { const hidden = copy || (!item.featured && i !== firstCta); return <li key={`${copy ? "h" : "v"}${i}`} aria-hidden={hidden || undefined}>
    {item.featured
      ? <a href={item.href} tabIndex={hidden ? -1 : undefined} style={tints(item.swatch)} className="flex h-10 items-center gap-2 whitespace-nowrap rounded-[8px] border border-[var(--edge)] bg-[var(--tint)] px-3 text-[13px] font-bold text-warm-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)] dark:shadow-none">
        {/* eslint-disable-next-line @next/next/no-img-element -- Our own bucket; the Worker has no image optimizer. */}
        {item.logo ? <span aria-hidden="true" className="grid size-5 place-items-center overflow-hidden rounded-[5px] border border-field-line bg-white"><img src={item.logo} alt="" width={20} height={20} loading="lazy" decoding="async" className="size-full object-contain" /></span>
          : <span aria-hidden="true" className="grid size-5 place-items-center rounded-[5px] text-[10px] font-bold text-white" style={{ background: item.swatch.solid }}>{item.initial}</span>}{item.name}
      </a>
      : <a href={item.href} tabIndex={hidden ? -1 : undefined} className="flex h-10 items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-dashed border-field-line-strong px-3 text-[13px] font-medium text-warm-gray-600">{PLUS}{item.name}</a>}
  </li>; });
  return <nav data-rail-surface="strip" aria-label={label} className={`fixed inset-x-0 z-30 overflow-hidden bg-warm-white/95 backdrop-blur-sm lg:hidden ${bottom ? "bottom-0 pb-[env(safe-area-inset-bottom)]" : "top-0 pt-[env(safe-area-inset-top)]"}`}>
    <ul data-rail-strip className={`flex w-max gap-2 p-2 hover:[animation-play-state:paused] motion-reduce:animate-none ${bottom ? "animate-[rail-marquee-reverse_linear_infinite]" : "animate-[rail-marquee_linear_infinite]"}`} style={duration}>{chips()}{chips(true)}</ul>
  </nav>;
}
