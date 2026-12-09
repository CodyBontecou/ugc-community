import { test } from "node:test";
import assert from "node:assert/strict";
import { halfOnScreen, observeRailImpressions, railLink, visibleRailItems, type RailSighting } from "./rail-impressions";

type Rect = { left: number; right: number; top: number; bottom: number; width: number; height: number };
const box = (left: number, top: number, width = 100, height = 40): Rect => ({ left, top, width, height, right: left + width, bottom: top + height });
const HIDDEN = box(0, 0, 0, 0);

/** A rail link: `surface` is the data-rail-surface of its rail (null = not inside a rail). */
function link(href: string | null, surface: string | null, rect: Rect = box(0, 0), attrs: Record<string, string> = {}) {
  const all: Record<string, string> = { ...attrs, ...(href === null ? {} : { href }) };
  return {
    rect,
    getAttribute: (name: string) => all[name] ?? null,
    closest: (selector: string) => selector === "[data-rail-surface]" && surface ? { getAttribute: () => surface } : null,
    getBoundingClientRect: () => rect,
  };
}
const ORIGIN = "https://ugc.community";

test("rail links name the paid listing, or the Advertise card with no job", () => {
  const as = (l: ReturnType<typeof link>) => railLink(l as unknown as Element, ORIGIN);
  assert.deepEqual(as(link("/jobs/abc-123", "side")), { rail: "side", jobId: "abc-123" });
  assert.deepEqual(as(link(`${ORIGIN}/jobs/abc-123`, "strip")), { rail: "strip", jobId: "abc-123" });
  assert.deepEqual(as(link("/advertise", "strip")), { rail: "strip" });
  for (const l of [link("/jobs/abc", null), link("#", "side"), link(null, "side"), link("/jobs", "side"), link("https://evil.example/jobs/abc", "side"), link("/jobs/abc", "middle")]) assert.equal(as(l), null);
});

test("half on screen: hidden rails and mostly off-screen chips don't count", () => {
  assert.equal(halfOnScreen(box(10, 10), 400, 800), true);
  assert.equal(halfOnScreen(HIDDEN, 400, 800), false);
  assert.equal(halfOnScreen(box(-49, 0), 400, 800), true);
  assert.equal(halfOnScreen(box(-51, 0), 400, 800), false);
  assert.equal(halfOnScreen(box(351, 0), 400, 800), false);
});

function page(links: ReturnType<typeof link>[]) {
  let focused = true, visibility = "visible";
  const doc = Object.assign(new EventTarget(), {
    querySelector: () => (links.length ? {} : null),
    querySelectorAll: () => links,
    hasFocus: () => focused,
  });
  Object.defineProperty(doc, "visibilityState", { get: () => visibility });
  const win = Object.assign(new EventTarget(), { innerWidth: 400, innerHeight: 800, location: { origin: ORIGIN }, setInterval, clearInterval });
  return {
    doc: doc as unknown as Document, win: win as unknown as typeof window,
    focus(value: boolean) { focused = value; win.dispatchEvent(new Event(value ? "focus" : "blur")); },
    visibility(value: string) { visibility = value; doc.dispatchEvent(new Event("visibilitychange")); },
  };
}

test("only front faces count, and both strip copies of a chip are one item", () => {
  const { doc, win } = page([
    link("/jobs/a", "side", box(0, 0), { "data-rail-face": "front" }),
    link("/jobs/b", "side", box(0, 0), { "data-rail-face": "back" }),
    link("/jobs/c", "strip", box(10, 0)), link("/jobs/c", "strip", box(900, 0)),
    link("/advertise", "side", box(0, 700)),
  ]);
  assert.deepEqual([...visibleRailItems(doc, win)].sort(), ["side:", "side:a", "strip:c"]);
});

test("a card counts once per page after a full visible second, and a flip starts the new card's clock", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const card = link("/jobs/a", "side", box(0, 0), { "data-rail-face": "front" });
  const strip = link("/advertise", "strip", HIDDEN);
  const fixture = page([card, strip]);
  const seen: RailSighting[] = [];
  const stop = observeRailImpressions(s => seen.push(s), fixture.doc, fixture.win);
  t.mock.timers.tick(999); assert.deepEqual(seen, []);
  t.mock.timers.tick(1); assert.deepEqual(seen, [{ rail: "side", jobId: "a" }]);
  t.mock.timers.tick(5000); assert.equal(seen.length, 1);
  // The card flips to the Advertise card: it needs its own full second.
  const flipped = link("/advertise", "side", box(0, 0), { "data-rail-face": "front" });
  Object.assign(card, flipped);
  t.mock.timers.tick(1000); assert.equal(seen.length, 1);
  t.mock.timers.tick(1000); assert.deepEqual(seen.at(-1), { rail: "side" });
  stop();
});

test("blurred or hidden tabs don't count, and no rails means no sampling", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const fixture = page([link("/jobs/a", "strip", box(0, 0))]);
  const seen: RailSighting[] = [];
  const stop = observeRailImpressions(s => seen.push(s), fixture.doc, fixture.win);
  fixture.focus(false); t.mock.timers.tick(5000); assert.deepEqual(seen, []);
  fixture.focus(true); t.mock.timers.tick(500); fixture.visibility("hidden"); t.mock.timers.tick(5000); assert.deepEqual(seen, []);
  fixture.visibility("visible"); t.mock.timers.tick(2000); assert.deepEqual(seen, [{ rail: "strip", jobId: "a" }]);
  stop();
  const none = page([]);
  const off = observeRailImpressions(() => assert.fail("no rails"), none.doc, none.win);
  t.mock.timers.tick(5000); off();
});
