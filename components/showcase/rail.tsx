import type { CSSProperties, ReactNode } from "react";
import type { ShowcaseJob } from "@/lib/job-board/showcase";
import { brandInitial, brandSwatch, payFigure, type Swatch } from "@/lib/job-board/showcase-display";
import { FEATURED_SPOTS, spotsLeft } from "@/lib/job-board/featured-terms";

/**
 * The rotating rail (redesign canvas v3 "Rail", after TrustMRR's sponsor sidebars): tinted cards beside the page on
 * wide screens, logo strips above the page and pinned to the bottom on narrower ones. Featured listings fill the
 * 20 spots; empty spots show house cards ("Your job here", "Advertise"); a thin pool is padded with the best-paying
 * open jobs so the same card doesn't fill a whole column.
 *
 * Plain markup for the public Worker. lib/public-site/rail.ts flips the cards every 10 seconds, reading the pool
 * from the JSON script below; without it the first cards simply stay put.
 */
export type RailItem = {
  href: string; name: string; initial: string; line: string; tag: string; eyebrow: string;
  swatch: Pick<Swatch, "solid" | "tint" | "tintDark" | "edge" | "edgeDark">;
};
export type RailPool = { items: RailItem[]; open: number };

const VISIBLE = 9; // 5 cards on the left, 4 on the right (its fifth slot is the static Advertise card).
const HOUSE_SWATCH = { solid: "#E0533F", tint: "#FFF5F3", tintDark: "#1E1412", edge: "#F6CFC6", edgeDark: "#3A221E" };
const INK_SWATCH = { solid: "#1A1614", tint: "#FDF9F7", tintDark: "#141414", edge: "#EFE2DB", edgeDark: "#262626" };

/** `held` counts every spot taken, paid listings still in review included, so the "spots left" count matches checkout. */
export function railPool(featured: ShowcaseJob[], fillers: ShowcaseJob[], priceLabel: string, held = featured.length): RailPool {
  const open = spotsLeft(Math.max(held, featured.length));
  const card = (job: ShowcaseJob, eyebrow: string): RailItem => {
    const pay = payFigure(job);
    return { href: `/jobs/${job.id}`, name: job.company, initial: brandInitial(job.company), line: job.title, tag: pay.numeric ? `${pay.value} / video` : pay.value, eyebrow, swatch: brandSwatch(job.company) };
  };
  const house: RailItem[] = [
    { href: "/advertise", name: "Your job here", initial: "+", line: `Shown to every creator for 14 days. ${open} of ${FEATURED_SPOTS} spots open.`, tag: `Feature from ${priceLabel}`, eyebrow: "", swatch: HOUSE_SWATCH },
    { href: "/advertise#sponsor", name: "Advertise here", initial: "Ad", line: "Creator tools: reach people looking for paid UGC work.", tag: `${open}/${FEATURED_SPOTS} spots left`, eyebrow: "", swatch: INK_SWATCH },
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
const face = "absolute inset-0 flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[14px] border border-[var(--edge)] bg-[var(--tint)] px-4 py-3 text-center text-warm-gray-900 [backface-visibility:hidden] dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]";

/** One face of a card. The browser script fills faces with the same structure (lib/public-site/rail.ts). */
function Face({ item, back }: { item?: RailItem; back?: boolean }) {
  return <a href={item?.href || "#"} data-rail-face={back ? "back" : "front"} aria-hidden={back || undefined} tabIndex={back ? -1 : undefined}
    className={`${face} ${back ? "[transform:rotateY(180deg)]" : ""}`} style={item ? tints(item.swatch) : undefined}>
    {item && <>
      {item.eyebrow && <span data-rail-eyebrow className="font-mono text-[10px] uppercase tracking-[0.08em] text-warm-gray-600">{item.eyebrow}</span>}
      <span data-rail-initial aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[9px] text-[15px] font-bold text-white" style={{ background: item.swatch.solid }}>{item.initial}</span>
      <strong data-rail-name className="line-clamp-1 text-[15px] font-semibold tracking-[-0.01em]">{item.name}</strong>
      <span data-rail-line className="line-clamp-2 text-[12.5px] leading-[1.4] text-warm-gray-600">{item.line}</span>
      <span data-rail-tag className="mt-0.5 rounded-full bg-surface px-2 py-0.5 font-mono text-[11.5px] font-semibold">{item.tag}</span>
    </>}
  </a>;
}

function Card({ item, slot }: { item: RailItem; slot: number }) {
  return <li data-rail-card={slot} className="min-h-0 flex-1 [perspective:900px]">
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

/**
 * TrustMRR's shell on wide screens (1280px+): two rails pinned edge to edge at full viewport height, the page in a
 * bordered center column between them. Narrower screens get logo strips above and pinned below the page instead.
 */
export function RailLayout({ pool, children }: { pool: RailPool | null; children: ReactNode }) {
  if (!pool?.items.length) return <div className="@container pt-14 md:pt-16">{children}</div>;
  // Below the fixed navbar, the full height of the window; the cards share it evenly.
  const column = "sticky top-16 hidden h-[calc(100vh-64px)] min-w-0 flex-col gap-3 p-3 min-[1280px]:flex";
  return <div data-rail="" className="relative pt-14 md:pt-16 max-[1279px]:pb-[60px]">
    <RailData pool={pool} />
    <Strip pool={pool} label="Featured jobs" />
    <div className="min-[1280px]:grid min-[1280px]:grid-cols-[clamp(200px,16vw,300px)_minmax(0,1fr)_clamp(200px,16vw,300px)] min-[1280px]:items-start">
      <aside aria-label="Featured jobs" className={column}>
        <ul className="flex min-h-0 flex-1 flex-col gap-3">{[0, 1, 2, 3, 4].map(slot => <Card key={slot} slot={slot} item={at(pool, slot)} />)}</ul>
      </aside>
      <div className="@container min-h-[calc(100vh-64px)] min-w-0 bg-surface min-[1280px]:border-x min-[1280px]:border-field-line">{children}</div>
      <aside aria-label="More featured jobs" className={column}>
        <ul className="flex min-h-0 flex-[4_1_0] flex-col gap-3">{[5, 6, 7, 8].map(slot => <Card key={slot} slot={slot} item={at(pool, slot)} />)}</ul>
        <a href="/advertise" className="flex min-h-0 flex-[1_1_0] flex-col items-center justify-center gap-1 rounded-[14px] border-[1.5px] border-dashed border-field-line-strong text-warm-gray-600 hover:text-warm-gray-900">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" /></svg>
          <span className="text-[15px] font-medium text-warm-gray-900">Advertise</span>
          <span className="font-mono text-[13px]">{pool.open}/{FEATURED_SPOTS} spots left</span>
        </a>
        <button type="button" data-rail-toggle aria-pressed="false" className="-my-1 h-5 shrink-0 text-[11px] text-warm-gray-500 underline-offset-2 hover:text-warm-gray-900 hover:underline">Pause rotation</button>
      </aside>
    </div>
    <Strip pool={pool} label="More featured jobs" bottom />
  </div>;
}

/** Narrow screens: a scrolling strip of logo chips. The bottom one is pinned like TrustMRR's mobile banner. */
function Strip({ pool, label, bottom }: { pool: RailPool; label: string; bottom?: boolean }) {
  const items = bottom ? [...pool.items.slice(Math.ceil(pool.items.length / 2)), ...pool.items.slice(0, Math.ceil(pool.items.length / 2))] : pool.items;
  const chips = (hidden?: boolean) => items.map((item, i) => <li key={`${hidden ? "h" : "v"}${i}`} aria-hidden={hidden || undefined}>
    <a href={item.href} tabIndex={hidden ? -1 : undefined} style={tints(item.swatch)} className="flex h-10 items-center gap-2 whitespace-nowrap rounded-[10px] border border-[var(--edge)] bg-[var(--tint)] px-3.5 text-sm font-semibold text-warm-gray-900 dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]">
      <span aria-hidden="true" className="grid size-5 place-items-center rounded-[5px] text-[10px] font-bold text-white" style={{ background: item.swatch.solid }}>{item.initial}</span>{item.name}
    </a>
  </li>);
  return <nav aria-label={label} className={`overflow-hidden border-field-line bg-warm-white/95 backdrop-blur-sm min-[1280px]:hidden ${bottom ? "fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)]" : "relative z-[1] border-b"}`}>
    <ul className={`flex w-max gap-2 px-2.5 py-2.5 hover:[animation-play-state:paused] motion-reduce:animate-none ${bottom ? "animate-[rail-marquee-reverse_60s_linear_infinite]" : "animate-[rail-marquee_50s_linear_infinite]"}`}>{chips()}{chips(true)}</ul>
  </nav>;
}
