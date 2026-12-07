// Browser-only: filter the job feed in place. Every feed control is a plain link or GET form, so the page works
// without this. With it, a filter, sort, page link or search on the same page fetches that URL and swaps in the new
// #jobs section instead of reloading, so the header doesn't flash and the scroll position stays put.

import { PAY_STOPS } from "../job-board/pay";

let installed = false;
let controller: AbortController | undefined;

/** The feed URL for a pay slider form: its slider stops become dollars (min, max), and the ends mean no limit. */
export function payFormUrl(url: URL, form: FormData) {
  const top = PAY_STOPS.length - 1;
  let lo = Number(form.get("minStep")), hi = Number(form.get("maxStep"));
  if (!(lo >= 0 && lo <= top)) lo = 0;
  if (!(hi >= 0 && hi <= top)) hi = top;
  if (lo > hi) [lo, hi] = [hi, lo];
  url.search = "";
  for (const [key, value] of form) if (typeof value === "string" && value.trim() && key !== "minStep" && key !== "maxStep") url.searchParams.append(key, value.trim());
  if (lo > 0) url.searchParams.set("min", String(PAY_STOPS[lo]));
  if (hi < top && hi > 0) url.searchParams.set("max", String(PAY_STOPS[hi]));
  return url;
}

/** The URL a click or submit would load, when it stays on this page's feed (same path). Null otherwise. */
export function feedTarget(href: string, here: { origin: string; pathname: string }) {
  let url: URL;
  try { url = new URL(href, here.origin + here.pathname); } catch { return null; }
  if (url.origin !== here.origin || url.pathname !== here.pathname) return null;
  url.hash = "";
  return url;
}

async function load(url: URL, push: boolean, onSwap: () => void) {
  const section = document.getElementById("jobs");
  if (!section) { location.assign(url); return; }
  controller?.abort();
  const current = controller = new AbortController();
  section.setAttribute("aria-busy", "true");
  try {
    const response = await fetch(url, { signal: current.signal, credentials: "same-origin", headers: { Accept: "text/html" } });
    if (!response.ok) throw new Error(String(response.status));
    const next = new DOMParser().parseFromString(await response.text(), "text/html");
    const fresh = next.getElementById("jobs");
    if (!fresh || current !== controller) throw new Error("no feed");
    // Keep the toolbar exactly where it is on screen: the swap only changes what's below it.
    const toolbar = () => document.querySelector("#jobs [data-feed-nav]")?.getBoundingClientRect().top ?? 0;
    const before = toolbar();
    // Keep keyboard focus on the same control (the search field, a menu) after the swap.
    const focused = document.activeElement instanceof HTMLElement && section.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused?.getAttribute("name") ? `[name="${focused.getAttribute("name")}"]` : null;
    section.replaceWith(fresh);
    if (focusKey) fresh.querySelector<HTMLElement>(focusKey)?.focus({ preventScroll: true });
    if (push) history.pushState({ feed: true }, "", url);
    if (next.title) document.title = next.title;
    // From a page link at the bottom of a long list, bring the toolbar back into view below the sticky header.
    const after = toolbar();
    window.scrollBy(0, before < 0 ? after - 80 : after - before);
    onSwap();
  } catch (error) {
    if ((error as Error).name === "AbortError") return;
    location.assign(url);
  } finally {
    if (current === controller) document.getElementById("jobs")?.removeAttribute("aria-busy");
  }
}

export function installFeedFiltering(onSwap: () => void = () => {}) {
  if (installed || !document.getElementById("jobs")) return;
  installed = true;
  history.replaceState({ feed: true, ...(history.state || {}) }, "");
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("#jobs a[href]") : null;
    if (!link || link.target || link.hasAttribute("download") || link.getAttribute("href")!.startsWith("#")) return;
    // Only the feed's own controls (marked data-feed-nav): job links and links to other pages navigate normally.
    if (!link.closest("[data-feed-nav]")) return;
    const url = feedTarget(link.getAttribute("href")!, location);
    if (!url) return;
    event.preventDefault();
    link.closest("details")?.removeAttribute("open");
    void load(url, true, onSwap);
  });
  document.addEventListener("submit", event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches("#jobs form[role='search'], #jobs form[data-feed-form]") || form.method.toLowerCase() !== "get") return;
    const url = feedTarget(form.getAttribute("action") || location.pathname, location);
    if (!url) return;
    event.preventDefault();
    form.closest("details")?.removeAttribute("open");
    if (form.matches("[data-feed-form]")) payFormUrl(url, new FormData(form));
    else {
      url.search = "";
      for (const [key, value] of new FormData(form)) if (typeof value === "string" && value.trim()) url.searchParams.append(key, value.trim());
    }
    void load(url, true, onSwap);
  });
  window.addEventListener("popstate", () => {
    if (history.state?.feed) void load(new URL(location.href), false, onSwap);
  });
}
