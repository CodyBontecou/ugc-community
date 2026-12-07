// Browser-safe: which card each rail slot shows, shared by the server render (components/showcase/rail.tsx) and the
// flip script (lib/public-site/rail.ts).

export type RailSwatch = { solid: string; tint: string; tintDark: string; edge: string; edgeDark: string };
export type RailItem = { href: string; name: string; initial: string; line: string; featured: boolean; swatch: RailSwatch };
/** Paid listings and the calls to advertise that fill every slot they don't. */
export type RailPool = { featured: RailItem[]; ctas: RailItem[]; open: number };

/** 5 cards on the left rail (slots 0-4), 4 on the right (5-8); the right rail's last place is the static Advertise card. */
export const RAIL_SLOTS = 9;
/** Paid listings take slots in this order: the top of each rail first, alternating sides, working down. */
export const PAID_ORDER = [0, 5, 1, 6, 2, 7, 3, 8, 4];

/**
 * The card in every slot at a given turn (turn 0 is the server render). Each paid listing has exactly one slot and is
 * never on screen twice: up to nine stay put; with more, all nine slots rotate through them. The remaining slots show
 * calls to advertise, rotating so no two on screen are the same (when there are enough of them).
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
