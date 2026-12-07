import assert from "node:assert/strict";
import test from "node:test";
import { dealSpots, PAID_ORDER, RAIL_SLOTS, railSlots, STRIP_MIN_CHIPS, stripItems, type RailItem } from "./rail-plan";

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

test("a listing gets one card per spot it bought, dealt round-robin and capped", () => {
  assert.deepEqual(dealSpots(["a", "b", "c"], [1, 3, 2], 20), ["a", "b", "c", "b", "c", "b"]);
  assert.deepEqual(dealSpots(["a", "b"], [5, 5], 3), ["a", "b", "a"]);
  assert.deepEqual(dealSpots([], [], 20), []);
});

test("strips show each paid spot once, split top/bottom, and fill the rest with Advertise", () => {
  for (const n of [0, 1, 2, 3, 9, 20]) {
    const pool = { featured: paid(n), ctas };
    const top = stripItems(pool), bottom = stripItems(pool, true);
    for (const strip of [top, bottom]) {
      assert.ok(strip.length >= STRIP_MIN_CHIPS, `${n} paid: strip is full`);
      assert.ok(strip.some(s => s === cta), `${n} paid: an Advertise chip is always there`);
    }
    const shown = [...top, ...bottom].filter(s => s.featured).map(s => s.name);
    assert.deepEqual(shown.sort(), paid(n).map(p => p.name).sort(), `${n} paid: every paid spot exactly once across both strips`);
  }
  // One paid spot: on the top strip only, not repeated.
  assert.equal(stripItems({ featured: paid(1), ctas }).filter(s => s.featured).length, 1);
  assert.equal(stripItems({ featured: paid(1), ctas }, true).filter(s => s.featured).length, 0);
});

test("a brand with two spots shows on both rails, and in both strips", () => {
  const nexa = item("Nexa", true), pool = { featured: dealSpots([nexa], [2], 20), ctas };
  assert.deepEqual([railSlots(pool)[PAID_ORDER[0]], railSlots(pool)[PAID_ORDER[1]]], [nexa, nexa]);
  assert.equal(railSlots(pool).filter(s => s === nexa).length, 2);
  assert.equal(stripItems(pool).filter(s => s === nexa).length, 1);
  assert.equal(stripItems(pool, true).filter(s => s === nexa).length, 1);
});
