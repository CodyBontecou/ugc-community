import type { CSSProperties, ReactNode } from "react";
import type { ShowcaseJob } from "@/lib/job-board/showcase";
import { brandInitial, brandSwatch, payFigure, type Swatch } from "@/lib/job-board/showcase-display";
import { FEATURED_SPOTS, spotsLeft } from "@/lib/job-board/featured-terms";

/**
 * TrustMRR's page shell (checked against trustmrr.com at 1440x900 on 2026-12-07): no site navbar; two rails fixed to
 * the window edges, each a sixth of the width and the full height, five flipping cards per rail (the right one ends
 * with the dashed Advertise card); the page in a max-w-5xl column between them, in a monospace face. Below 1024px the
 * rails become logo strips, one above the page and one pinned to the bottom.
 *
 * Featured listings fill the 20 spots; empty spots show house cards; a thin pool is padded with the best-paying jobs.
 * Plain markup for the public Worker. lib/public-site/rail.ts flips the cards every 10 seconds from the JSON pool.
 */
export type RailItem = { href: string; name: string; initial: string; line: string; featured: boolean; swatch: Pick<Swatch, "solid" | "tint" | "tintDark" | "edge" | "edgeDark"> };
export type RailPool = { items: RailItem[]; open: number };

const VISIBLE = 9; // 5 cards on the left, 4 on the right (its fifth slot is the static Advertise card).
const HOUSE_SWATCH = { solid: "#E0533F", tint: "#FFF5F3", tintDark: "#2A1714", edge: "#F6CFC6", edgeDark: "#3F241F" };
const INK_SWATCH = { solid: "#1A1614", tint: "#FDF9F7", tintDark: "#171717", edge: "#EFE2DB", edgeDark: "#262626" };

/** `held` counts every spot taken, paid listings still in review included, so the "spots left" count matches checkout. */
export function railPool(featured: ShowcaseJob[], fillers: ShowcaseJob[], priceLabel: string, held = featured.length): RailPool {
  const open = spotsLeft(Math.max(held, featured.length));
  const card = (job: ShowcaseJob, eyebrow: string): RailItem => {
    const pay = payFigure(job);
    return { href: `/jobs/${job.id}`, name: job.company, initial: brandInitial(job.company), line: `${pay.numeric ? `${pay.value}/video` : pay.value} · ${job.title}`, featured: eyebrow === "Featured", swatch: brandSwatch(job.company) };
  };
  const house: RailItem[] = [
    { href: "/advertise", name: "Your job here", initial: "+", line: `Show your job to every creator here for 14 days. From ${priceLabel}.`, featured: false, swatch: HOUSE_SWATCH },
    { href: "/advertise#sponsor", name: "Advertise here", initial: "Ad", line: `Reach creators looking for paid UGC work. ${open}/${FEATURED_SPOTS} spots left.`, featured: false, swatch: INK_SWATCH },
  ];
  const items: RailItem[] = [];
  featured.slice(0, FEATURED_SPOTS).forEach((job, i) => { items.push(card(job, "Featured")); if (i % 4 === 3) items.push(house[(i >> 2) % 2]); });
  if (open) items.push(...house);
  for (const job of fillers) {
    if (items.length >= VISIBLE + 2) break;
    if (!featured.some(f => f.id === job.id)) items.push(card(job, "Top pay"));
  }
  return { items, open };
}

const tints = (swatch: RailItem["swatch"]) => ({ "--tint": swatch.tint, "--tint-dark": swatch.tintDark, "--edge": swatch.edge, "--edge-dark": swatch.edgeDark }) as CSSProperties;
export const RAIL_FACE = "absolute inset-0 flex flex-col items-center justify-center gap-1 overflow-hidden rounded-[10px] border border-[var(--edge)] bg-[var(--tint)] p-3 text-center text-warm-gray-900 transition-colors [backface-visibility:hidden] hover:border-warm-gray-400 dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]";

/** One face of a card: logo, name, two lines. lib/public-site/rail.ts fills faces with the same structure. */
function Face({ item, back }: { item?: RailItem; back?: boolean }) {
  return <a href={item?.href || "#"} data-rail-face={back ? "back" : "front"} aria-hidden={back || undefined} tabIndex={back ? -1 : undefined}
    className={`${RAIL_FACE} ${back ? "[transform:rotateY(180deg)]" : ""}`} style={item ? tints(item.swatch) : undefined}>
    {item && <>
      <span data-rail-initial aria-hidden="true" className="mb-1 grid size-6 shrink-0 place-items-center rounded-[6px] text-[12px] font-bold text-white" style={{ background: item.swatch.solid }}>{item.initial}</span>
      <strong data-rail-name className="line-clamp-1 text-[14px] font-bold">{item.name}</strong>
      <span data-rail-line className="line-clamp-2 text-[12px] leading-[1.45] text-warm-gray-600">{item.line}</span>
    </>}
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
  return <script type="application/json" id="rail-pool" dangerouslySetInnerHTML={{ __html: JSON.stringify(pool.items).replace(/</g, "\\u003c") }} />;
}

const at = (pool: RailPool, slot: number) => pool.items[slot % pool.items.length];

/** The whole page: fixed rails, and `children` in the center column (footer included: the rails cover the edges). */
export function Shell({ pool, children }: { pool: RailPool | null; children: ReactNode }) {
  const rail = "fixed top-0 z-20 hidden h-screen w-[16.666%] flex-col gap-4 p-4 lg:flex";
  return <div data-rail={pool?.items.length ? "" : undefined} className="mono-shell min-h-screen bg-warm-white text-warm-gray-900">
    {pool?.items.length ? <>
      <RailData pool={pool} />
      <Strip pool={pool} label="Featured jobs" />
      <aside aria-label="Featured jobs" className={`${rail} left-0`}>
        <ul className="flex min-h-0 flex-1 flex-col gap-4">{[0, 1, 2, 3, 4].map(slot => <Card key={slot} slot={slot} item={at(pool, slot)} />)}</ul>
      </aside>
      <aside aria-label="More featured jobs" className={`${rail} right-0`}>
        <ul className="flex min-h-0 flex-[4_1_0] flex-col gap-4">{[5, 6, 7, 8].map(slot => <Card key={slot} slot={slot} item={at(pool, slot)} />)}</ul>
        <a href="/advertise" className="relative flex min-h-0 flex-[1_1_0] flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-field-line-strong text-warm-gray-500 hover:border-warm-gray-500 hover:text-warm-gray-900">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1zm13.5 2A4.5 4.5 0 0 0 14 7.97v8.05A4.5 4.5 0 0 0 16.5 12z" /></svg>
          <span className="text-[13px] font-medium text-warm-gray-700">Advertise</span>
          <span className="text-[12px]">{pool.open}/{FEATURED_SPOTS} spots left</span>
        </a>
        {/* Rotation pauses on hover and focus; this keeps a keyboard way to stop it for good. */}
        <button type="button" data-rail-toggle aria-pressed="false" className="sr-only focus:not-sr-only focus:text-[11px]">Pause rotation</button>
      </aside>
    </> : null}
    <main className="pb-[72px] pt-14 lg:mx-[16.666%] lg:pb-0 lg:pt-0">{children}</main>
    {pool?.items.length ? <Strip pool={pool} label="More featured jobs" bottom /> : null}
  </div>;
}

/** Narrow screens: a scrolling strip of logo chips, at the top and pinned at the bottom, like TrustMRR's phone layout. */
function Strip({ pool, label, bottom }: { pool: RailPool; label: string; bottom?: boolean }) {
  const items = bottom ? [...pool.items.slice(Math.ceil(pool.items.length / 2)), ...pool.items.slice(0, Math.ceil(pool.items.length / 2))] : pool.items;
  const chips = (hidden?: boolean) => items.map((item, i) => <li key={`${hidden ? "h" : "v"}${i}`} aria-hidden={hidden || undefined}>
    <a href={item.href} tabIndex={hidden ? -1 : undefined} style={tints(item.swatch)} className="flex h-10 items-center gap-2 whitespace-nowrap rounded-[8px] border border-[var(--edge)] bg-[var(--tint)] px-3 text-[13px] font-bold text-warm-gray-900 dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]">
      <span aria-hidden="true" className="grid size-5 place-items-center rounded-[5px] text-[10px] font-bold text-white" style={{ background: item.swatch.solid }}>{item.initial}</span>{item.name}
    </a>
  </li>);
  return <nav aria-label={label} className={`fixed inset-x-0 z-30 overflow-hidden bg-warm-white/95 backdrop-blur-sm lg:hidden ${bottom ? "bottom-0 pb-[env(safe-area-inset-bottom)]" : "top-0"}`}>
    <ul className={`flex w-max gap-2 p-2 hover:[animation-play-state:paused] motion-reduce:animate-none ${bottom ? "animate-[rail-marquee-reverse_60s_linear_infinite]" : "animate-[rail-marquee_50s_linear_infinite]"}`}>{chips()}{chips(true)}</ul>
  </nav>;
}
