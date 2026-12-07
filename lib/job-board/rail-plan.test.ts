import assert from "node:assert/strict";
import test from "node:test";
import { PAID_ORDER, RAIL_SLOTS, railSlots, type RailItem } from "./rail-plan";

const item = (name: string, featured: boolean): RailItem => ({ href: `/${name}`, name, initial: name[0], line: "", featured, swatch: { solid: "", tint: "", tintDark: "", edge: "", edgeDark: "" } });
const paid = (n: number) => Array.from({ length: n }, (_, i) => item(`brand${i}`, true));
const ctas = Array.from({ length: 9 }, (_, i) => item(`cta${i}`, false));
const names = (slots: (RailItem | undefined)[]) => slots.map(s => s?.name);

test("each paid listing gets exactly one slot, top of each rail first; every other slot is a call to advertise", () => {
  for (const n of [0, 1, 2, 5, 9]) {
    const slots = railSlots({ featured: paid(n), ctas });
    assert.equal(slots.length, RAIL_SLOTS);
    assert.ok(slots.every(Boolean), "no empty slot");
    const shown = slots.filter(s => s!.featured).map(s => s!.name);
    assert.deepEqual([...shown].sort(), paid(n).map(p => p.name).sort(), `${n} paid: each once`);
    PAID_ORDER.slice(0, n).forEach((slot, k) => assert.equal(slots[slot]!.name, `brand${k}`));
    const house = slots.filter(s => !s!.featured).map(s => s!.name);
    assert.equal(new Set(house).size, house.length, `${n} paid: no call to advertise twice`);
  }
  assert.deepEqual([railSlots({ featured: paid(1), ctas })[0]?.name, railSlots({ featured: paid(2), ctas })[5]?.name], ["brand0", "brand1"]);
});

test("paid cards stay put while the calls to advertise rotate to new messages", () => {
  const pool = { featured: paid(2), ctas };
  for (let turn = 1; turn < 12; turn++) {
    const before = railSlots(pool, turn - 1), after = railSlots(pool, turn);
    assert.equal(after[0], before[0]); assert.equal(after[5], before[5]);
    assert.notDeepEqual(names(after), names(before));
    const house = after.filter(s => !s!.featured).map(s => s!.name);
    assert.equal(new Set(house).size, house.length);
  }
  // With no paid listings all nine slots are calls to advertise and still rotate.
  assert.notDeepEqual(names(railSlots({ featured: [], ctas }, 1)), names(railSlots({ featured: [], ctas }, 0)));
});

test("more than nine paid listings rotate through every slot, never twice on screen, with no calls to advertise", () => {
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
