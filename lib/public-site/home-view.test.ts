import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { HOME_VIEW_KEY, HOME_VIEW_SCRIPT } from "../home-view";

/** Runs the head script against a minimal page: <html>, two toggle buttons, localStorage and the URL's query. */
function page({ stored = null as string | null, search = "", storageThrows = false } = {}) {
  const store = new Map<string, string>(stored === null ? [] : [[HOME_VIEW_KEY, stored]]);
  const attrs = new Map<string, string>();
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  // The tabs sit 400px down; content above them is 120px taller in the Creators view.
  const button = (choice: string) => { const a = new Map([["data-home-view-choice", choice]]); return { attrs: a, getAttribute: (k: string) => a.get(k) ?? null, setAttribute: (k: string, v: string) => void a.set(k, v), closest() { return this; },
    getBoundingClientRect: () => ({ top: 400 + (attrs.get("data-home-view") === "creators" ? 120 : 0) - scrolled }) }; };
  let scrolled = 0;
  const buttons = [button("jobs"), button("creators")];
  const on = (type: string, fn: (event: unknown) => void) => { (listeners[type] ??= []).push(fn); };
  const localStorage = {
    getItem: (k: string) => { if (storageThrows) throw new Error("blocked"); return store.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (storageThrows) throw new Error("blocked"); store.set(k, v); },
  };
  const document = { documentElement: { getAttribute: (k: string) => attrs.get(k) ?? null, setAttribute: (k: string, v: string) => void attrs.set(k, v) }, querySelectorAll: () => buttons, addEventListener: on };
  runInNewContext(HOME_VIEW_SCRIPT, { document, localStorage, location: { search }, URLSearchParams, window: { addEventListener: on, scrollBy: ({ top }: { top: number }) => { scrolled += top; } } });
  return {
    view: () => attrs.get("data-home-view"), stored: () => store.get(HOME_VIEW_KEY) ?? null,
    pressed: () => buttons.map(b => b.attrs.get("aria-pressed")),
    click: (i: number) => listeners.click.forEach(fn => fn({ target: buttons[i] })),
    tabTop: () => buttons[0].getBoundingClientRect().top,
  };
}

test("a first visit shows jobs; a click switches to creators and remembers it", () => {
  const first = page();
  assert.equal(first.view(), "jobs");
  assert.deepEqual(first.pressed(), ["true", "false"]);
  first.click(1);
  assert.equal(first.view(), "creators");
  assert.equal(first.stored(), "creators");
  assert.deepEqual(first.pressed(), ["false", "true"]);
  // The refresh: same storage, a new page.
  assert.equal(page({ stored: first.stored() }).view(), "creators");
});

test("?view= opens and remembers a view; junk values fall back to jobs", () => {
  const linked = page({ search: "?view=creators" });
  assert.equal(linked.view(), "creators");
  assert.equal(linked.stored(), "creators");
  assert.equal(page({ stored: "creators", search: "?view=jobs" }).view(), "jobs");
  assert.equal(page({ stored: "<script>" }).view(), "jobs");
  assert.equal(page({ stored: "creators", search: "?view=nope" }).view(), "creators");
});

test("blocked storage still shows jobs and still switches for this page", () => {
  const blocked = page({ storageThrows: true });
  assert.equal(blocked.view(), "jobs");
  blocked.click(1);
  assert.equal(blocked.view(), "creators");
});

test("switching keeps the pressed tab where it was on screen, though the rows above it change height", () => {
  const view = page();
  const before = view.tabTop();
  view.click(1);
  assert.equal(view.view(), "creators");
  assert.equal(view.tabTop(), before);
  view.click(0);
  assert.equal(view.tabTop(), before);
});
