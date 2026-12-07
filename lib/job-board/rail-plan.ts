// Browser-safe: which card each rail slot shows, shared by the server render (components/showcase/rail.tsx) and the
// flip script (lib/public-site/rail.ts).

export type RailSwatch = { solid: string; tint: string; tintDark: string; edge: string; edgeDark: string };
/** `logo`: the served path of the brand's logo (shown on a white tile in place of the initial), when it has one. */
export type RailItem = { href: string; name: string; initial: string; logo?: string | null; line: string; featured: boolean; swatch: RailSwatch };
/** The small brand mark on a paid card: the logo on white, or the initial on the swatch color. Shared by both renderers. */
export const RAIL_MARK = "mb-1 grid size-6 shrink-0 place-items-center overflow-hidden rounded-[6px] text-[12px] font-bold text-white";
export const RAIL_LOGO = `${RAIL_MARK} border border-field-line bg-white`;
/** Paid listings and the calls to advertise that fill every slot they don't. */
export type RailPool = { featured: RailItem[]; ctas: RailItem[]; open: number };

const FACE = "absolute inset-0 flex flex-col items-center justify-center gap-1 overflow-hidden rounded-[10px] p-3 text-center transition-[border-color,box-shadow,color] [backface-visibility:hidden]";
/** Paid: the brand's tint, a solid edge and a lift, so it is the card that stands out. */
export const RAIL_PAID = `${FACE} border border-[var(--edge)] bg-[var(--tint)] text-warm-gray-900 shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_-6px_rgba(0,0,0,0.12)] hover:border-warm-gray-400 hover:shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_22px_-8px_rgba(0,0,0,0.2)] dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)] dark:shadow-none`;
/** Open slot: dashed outline, a plus, "Advertise". Quiet on purpose. */
export const RAIL_OPEN = `${FACE} border border-dashed border-field-line-strong text-warm-gray-500 hover:border-warm-gray-500 hover:text-warm-gray-900`;
export const railFaceClass = (item?: RailItem) => (item && !item.featured ? RAIL_OPEN : RAIL_PAID);

/** 5 cards on the left rail (slots 0-4), 4 on the right (5-8); the right rail's last place is the static Advertise card. */
export const RAIL_SLOTS = 9;
/** Paid listings take slots in this order: the top of each rail first, alternating sides, working down. */
export const PAID_ORDER = [0, 5, 1, 6, 2, 7, 3, 8, 4];

/**
 * The card in every slot at a given turn (turn 0 is the server render). Each paid listing has exactly one slot and is
 * never on screen twice: up to nine stay put; with more, all nine slots rotate through them. The remaining slots show
 * the call to advertise (one card today, so they don't flip).
 */
export function railSlots(pool: Pick<RailPool, "featured" | "ctas">, turn = 0): (RailItem | undefined)[] {
  const slots: (RailItem | undefined)[] = Array(RAIL_SLOTS).fill(undefined);
  const paid = pool.featured, n = paid.length;
  if (n > RAIL_SLOTS) {
    PAID_ORDER.forEach((slot, k) => { slots[slot] = paid[(k + turn * RAIL_SLOTS) % n]; });
    return slots;
  }
  paid.forEach((item, k) => { slots[PAID_ORDER[k]] = item; });
  const open = PAID_ORDER.slice(n).sort((a, b) => a - b);
  const c = pool.ctas.length;
  // Step by the number of CTA slots so each turn brings new messages; step 1 when that would land on the same ones.
  const step = c ? open.length % c || 1 : 0;
  if (c) open.forEach((slot, j) => { slots[slot] = pool.ctas[(j + turn * step) % c]; });
  return slots;
}
