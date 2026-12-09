// Browser-only. Impressions for the rail cards (components/showcase/rail.tsx): the fixed side rails on wide screens and
// the scrolling logo strips on narrow ones. Rail cards flip every 10 seconds and strip chips scroll sideways, so an
// IntersectionObserver (which only reports when an element crosses the viewport edge) can't see what is showing.
// Instead the page is sampled once a second, and the same viewability clock as feed rows decides: a card counts when
// it stays at least half on screen for a whole second while the tab is visible and focused, once per page view.
import { impressionClock, IMPRESSION_RATIO } from "./impressions";

export type RailSurface = "side" | "strip";
/** What a rail link shows: a paid listing (its job id) or, with no jobId, the "+ Advertise" card. */
export type RailSighting = { rail: RailSurface; jobId?: string };
export const RAIL_SAMPLE_MS = 1000;

export function railLink(link: Element | null | undefined, origin = "https://ugc.community"): RailSighting | null {
  const surface = link?.closest?.("[data-rail-surface]")?.getAttribute("data-rail-surface");
  if (surface !== "side" && surface !== "strip") return null;
  const href = link!.getAttribute("href");
  if (!href || href === "#") return null;
  let url: URL;
  try { url = new URL(href, origin); } catch { return null; }
  if (url.origin !== origin) return null;
  if (url.pathname === "/advertise") return { rail: surface };
  const jobId = url.pathname.match(/^\/jobs\/([a-zA-Z0-9_-]{1,100})$/)?.[1];
  return jobId ? { rail: surface, jobId } : null;
}

const keyOf = (s: RailSighting) => `${s.rail}:${s.jobId ?? ""}`;
function sightingOf(key: string): RailSighting {
  const [rail, jobId] = key.split(":");
  return jobId ? { rail: rail as RailSurface, jobId } : { rail: rail as RailSurface };
}

/** At least half of the link's area inside the window. Hidden rails (display: none) have no box and never count. */
export function halfOnScreen(rect: Pick<DOMRect, "left" | "right" | "top" | "bottom" | "width" | "height">, width: number, height: number) {
  if (rect.width <= 0 || rect.height <= 0) return false;
  const w = Math.max(0, Math.min(rect.right, width) - Math.max(rect.left, 0));
  const h = Math.max(0, Math.min(rect.bottom, height) - Math.max(rect.top, 0));
  return w * h >= IMPRESSION_RATIO * rect.width * rect.height;
}

/** The rail items on screen now. A card's back face is turned away, so only front faces count. */
export function visibleRailItems(doc: Document, win: Pick<Window, "innerWidth" | "innerHeight" | "location">): Set<string> {
  const keys = new Set<string>();
  doc.querySelectorAll("[data-rail-surface] a[href]").forEach(link => {
    if (link.getAttribute("data-rail-face") === "back") return;
    const sighting = railLink(link, win.location.origin);
    if (sighting && halfOnScreen(link.getBoundingClientRect(), win.innerWidth, win.innerHeight)) keys.add(keyOf(sighting));
  });
  return keys;
}

export function observeRailImpressions(onImpression: (sighting: RailSighting) => void, doc = document, win = window) {
  if (!doc.querySelector("[data-rail-surface]")) return () => {};
  const clock = impressionClock(key => onImpression(sightingOf(key)));
  let showing = new Set<string>();
  const sample = () => {
    const now = visibleRailItems(doc, win);
    for (const key of showing) if (!now.has(key)) clock.visible(key, false);
    for (const key of now) clock.visible(key, true);
    showing = now;
  };
  const activity = () => clock.active(doc.visibilityState === "visible" && doc.hasFocus());
  sample(); activity();
  const timer = win.setInterval(sample, RAIL_SAMPLE_MS);
  doc.addEventListener("visibilitychange", activity);
  win.addEventListener("focus", activity); win.addEventListener("blur", activity);
  return () => {
    win.clearInterval(timer); clock.disconnect();
    doc.removeEventListener("visibilitychange", activity);
    win.removeEventListener("focus", activity); win.removeEventListener("blur", activity);
  };
}
