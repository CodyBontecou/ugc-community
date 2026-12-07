import assert from "node:assert/strict";
import test from "node:test";
import { PAID_ORDER, RAIL_SLOTS, railSlots, type RailItem } from "./rail-plan";

const item = (name: string, featured: boolean): RailItem => ({ href: `/${name}`, name, initial: name[0], line: "", featured, swatch: { solid: "", tint: "", tintDark: "", edge: "", edgeDark: "" } });
const paid = (n: number) => Array.from({ length: n }, (_, i) => item(`brand${i}`, true));
const names = (slots: (RailItem | undefined)[]) => slots.map(s => s?.name);

const cta = item("Advertise", false);
const ctas = [cta];

test("each paid listing gets exactly one slot, top of each rail first; every other slot is the Advertise card", () => {
  for (const n of [0, 1, 2, 5, 9]) {
    const slots = railSlots({ featured: paid(n), ctas });
    assert.equal(slots.length, RAIL_SLOTS);
    assert.ok(slots.every(Boolean), "no empty slot");
    const shown = slots.filter(s => s!.featured).map(s => s!.name);
    assert.deepEqual([...shown].sort(), paid(n).map(p => p.name).sort(), `${n} paid: each once`);
    PAID_ORDER.slice(0, n).forEach((slot, k) => assert.equal(slots[slot]!.name, `brand${k}`));
    assert.ok(slots.filter(s => !s!.featured).every(s => s === cta), `${n} paid: the rest are Advertise`);
  }
  assert.deepEqual([railSlots({ featured: paid(1), ctas })[0]?.name, railSlots({ featured: paid(2), ctas })[5]?.name], ["brand0", "brand1"]);
});

test("with nine or fewer paid listings nothing changes between turns, so no card flips", () => {
  for (const n of [0, 2, 9]) {
    const pool = { featured: paid(n), ctas };
    for (let turn = 1; turn < 6; turn++) assert.deepEqual(railSlots(pool, turn), railSlots(pool, 0));
  }
});

test("more than nine paid listings rotate through every slot, never twice on screen, with no Advertise card", () => {
  const pool = { featured: paid(14), ctas };
  const seen = new Set<string>();
  for (let turn = 0; turn < 14; turn++) {
    const slots = railSlots(pool, turn);
    assert.ok(slots.every(s => s?.featured));
    assert.equal(new Set(names(slots)).size, RAIL_SLOTS);
    slots.forEach(s => seen.add(s!.name));
  }
  assert.equal(seen.size, 14);
});
