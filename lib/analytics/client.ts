"use client";
import { CONSENT_KEY, REGION_KEY, SESSION_COOKIE, SESSION_SECONDS, referralSource, analyticsPath, type BrowserEvent, type EventProperties, type EventBatch, type RegionRule, type ConsentMode } from "./browser";

type QueuedEvent = EventBatch["events"][number];
let queue: QueuedEvent[] = [];
let inFlight = false;
let retryAfter = 0;
const SESSION_KEY = "ugc.analytics.session";

export function privacySignalSet() {
  return navigator.doNotTrack === "1" || Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl);
}
/** The stored choice: "granted", "denied", or null when the visitor has not chosen. */
export function consentChoice(): string | null {
  try { return localStorage.getItem(CONSENT_KEY); } catch { return "denied"; }
}
/** This tab's region rule, or null until /api/analytics/region has answered. */
export function regionRule(): RegionRule | null {
  try { const value = sessionStorage.getItem(REGION_KEY); return value === "opt-in" || value === "opt-out" ? value : null; } catch { return "opt-in"; }
}
let regionRequest: Promise<void> | undefined;
/** Looks up once per tab whether this visitor needs to opt in, then re-evaluates consent listeners. */
export function resolveRegion(): Promise<void> {
  if (typeof window === "undefined" || regionRule() || consentChoice() !== null || privacySignalSet()) return Promise.resolve();
  regionRequest ??= fetch("/api/analytics/region", { credentials: "same-origin", cache: "no-store" })
    .then(response => response.ok ? response.json() as Promise<{ rule?: unknown }> : null)
    .catch(() => null)
    .then(body => {
      // Anything but a clear "opt-out" answer keeps the opt-in prompt.
      try { sessionStorage.setItem(REGION_KEY, body?.rule === "opt-out" ? "opt-out" : "opt-in"); } catch { /* Stays opt-in. */ }
      window.dispatchEvent(new Event("analytics-consent"));
    })
    .finally(() => { regionRequest = undefined; });
  return regionRequest;
}
/** Explicit opt-in, or on by default outside opt-in regions. Privacy signals and "No thanks" always win. */
export function trackingAllowed() {
  if (typeof window === "undefined" || privacySignalSet()) return false;
  const choice = consentChoice();
  if (choice !== null) return choice === "granted";
  return regionRule() === "opt-out";
}
function consentMode(): ConsentMode {
  return consentChoice() === "granted" ? "explicit" : "default";
}
/** Show the opt-in prompt: only in opt-in regions, before a choice, without a privacy signal. */
export function promptNeeded() {
  return typeof window !== "undefined" && !privacySignalSet() && consentChoice() === null && regionRule() === "opt-in";
}
export function setTrackingConsent(granted: boolean) {
  try { localStorage.setItem(CONSENT_KEY, granted ? "granted" : "denied"); } catch { /* Storage disabled: remain off. */ }
  if (!granted) clearTracking();
  window.dispatchEvent(new Event("analytics-consent"));
}
export function clearTracking() {
  queue = [];
  document.cookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* Optional storage. */ }
}
// crypto.randomUUID exists only in secure contexts (https, localhost) and
// Safari 15.4+; plain-http LAN dev URLs like http://mac-mini:3000 lack it.
function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function context() {
  let id = document.cookie.split(";").map(v => v.trim()).find(v => v.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) id = uuid();
  document.cookie = `${SESSION_COOKIE}=${id}; Path=/; Max-Age=${SESSION_SECONDS}; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  let source = referralSource(document.referrer, location.origin, location.href);
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    if (saved?.id === id) source = saved.source;
    else sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id, source }));
  } catch { /* Referral remains coarse if storage is unavailable. */ }
  const device = matchMedia("(max-width: 767px)").matches ? "mobile" : matchMedia("(max-width: 1023px)").matches ? "tablet" : "desktop";
  return { sessionId: id, source, device } as const;
}
export function track(name: BrowserEvent, properties: EventProperties = {}, pathOverride?: string) {
  if (!trackingAllowed()) { clearTracking(); return; }
  const path = analyticsPath(pathOverride || location.pathname);
  if (!path) return;
  context(); // Ensure the consented session cookie exists before business requests.
  queue.push({ id: uuid(), occurredAt: new Date().toISOString(), name, path, properties });
  queue = queue.slice(-100);
  if (queue.length >= 10) void flush();
}
export async function flush(beacon = false) {
  if (!trackingAllowed()) { clearTracking(); return; }
  if (!queue.length || (!beacon && (inFlight || Date.now() < retryAfter))) return;
  const events = queue.splice(0, 20);
  // The design experiment arm this page was shown with, set by EXPERIMENT_SCRIPT (lib/experiments/design.ts).
  const arm = document.documentElement?.getAttribute("data-exp-arm") || undefined;
  const body = JSON.stringify({ consent: consentMode(), ...context(), arm, events });
  if (beacon && navigator.sendBeacon?.("/api/analytics/events", new Blob([body], { type: "application/json" }))) return;
  inFlight = true;
  try {
    const response = await fetch("/api/analytics/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
    if (!response.ok) {
      retryAfter = Date.now() + (response.status === 429 ? 60_000 : 15_000);
      if (response.status >= 500 || response.status === 429) queue = [...events, ...queue].slice(-100);
    }
  } catch { queue = [...events, ...queue].slice(-100); retryAfter = Date.now() + 15_000; }
  finally { inFlight = false; }
}
