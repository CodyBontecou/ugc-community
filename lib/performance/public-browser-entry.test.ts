import { after, test } from "node:test";
import assert from "node:assert/strict";

// The public pages' browser entry is an async module that React hoists into
// <head>. From cache it can run while the body is still parsing, so it must
// wait for the DOM before looking for the consent prompt and its buttons.
const originals = new Map<string, PropertyDescriptor | undefined>();
function install(key: string, value: unknown) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
after(() => { for (const [key, descriptor] of originals) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); });

test("the public entry waits for the DOM before wiring the consent prompt", async () => {
  const prompt = { hidden: true };
  const button = Object.assign(new EventTarget(), { dataset: { consent: "denied" } });
  const doc = Object.assign(new EventTarget(), {
    readyState: "loading" as DocumentReadyState,
    cookie: "",
    parsed: false,
    querySelector(selector: string) { return this.parsed && selector === ".analytics-consent-prompt" ? prompt : null; },
    querySelectorAll(selector: string) { return this.parsed && selector === "[data-consent]" ? [button] : []; },
  });
  install("document", doc);
  install("window", new EventTarget());
  install("navigator", { doNotTrack: "0", globalPrivacyControl: false });
  const local = new Map<string, string>();
  install("localStorage", { getItem: (key: string) => local.get(key) ?? null, setItem: (key: string, value: string) => local.set(key, value), removeItem: (key: string) => local.delete(key) });
  const session = new Map<string, string>();
  install("sessionStorage", { getItem: (key: string) => session.get(key) ?? null, setItem: (key: string, value: string) => session.set(key, value), removeItem: (key: string) => session.delete(key) });
  let regionLookups = 0;
  install("fetch", async (url: string) => { regionLookups++; assert.equal(url, "/api/analytics/region"); return Response.json({ rule: "opt-in" }); });
  install("location", { pathname: "/jobs", search: "", origin: "https://ugc.community", protocol: "https:" });

  await import("../public-site/browser");
  assert.equal(prompt.hidden, true, "nothing runs while the body is still parsing");

  doc.parsed = true;
  doc.readyState = "interactive";
  doc.dispatchEvent(new Event("DOMContentLoaded"));
  assert.equal(prompt.hidden, true, "the prompt waits for the region answer");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(regionLookups, 1);
  assert.equal(prompt.hidden, false, "an opt-in region shows the prompt once the DOM is ready");

  button.dispatchEvent(new Event("click"));
  assert.equal(local.get("ugc.analytics.consent"), "denied", "the consent buttons work");
  assert.equal(prompt.hidden, true, "choosing hides the prompt again");
});
