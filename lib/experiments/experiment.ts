import { REGION_KEY, CONSENT_KEY, regionRule } from "../analytics/browser";

// The one running experiment: control against a variant (docs/experiments.md).
//
// Privacy: only visitors analytics may measure are assigned: an explicit "Allow analytics", or no choice yet where
// analytics is on by default (outside the EEA, UK and CH), and never with Do Not Track or Global Privacy Control.
// Everyone else always sees control and is never measured.
//
// Assignment and exposure:
// - EXPERIMENT_SCRIPT runs inline in <head> of both page shells, after THEME_SCRIPT and before first paint. Pages carry
//   both versions; <html data-exp-view="variant"> picks one with CSS (app/globals.css, "Experiment"), so there is no
//   flash and the edge page cache needs no variant in its key.
// - The region answer reaches the head script with the page itself: the public Worker sets the ugc_region cookie
//   where analytics is on by default (withRegionCookie). Without it a first page view could not be assigned until
//   /api/analytics/region answered, after paint.
// - A visitor is assigned once, stored in localStorage. Assignment made when someone opts in mid-page takes effect
//   from their next page load, so a page never changes under them.
// - On a page load where the visitor is counted, <html data-exp-arm="..."> is set, browser event batches carry that
//   arm, and a cookie lets server outcomes (profile saved, application sent, job submitted) carry it too.
// - ?exp=variant|control previews an arm for this tab without counting; ?exp=off ends the preview.
export const EXPERIMENT = {
  key: "feed-mobile-apply-chip-2026-12",
  title: "Homepage feed rows on phones: Apply button",
  description: "On phones, a feed row ends at the pay figure (control) against a small flat Apply button under the pay figure, in the same style as the desktop Apply chip (variant). The whole row still opens the job. The desktop row is the same in both arms.",
  arms: ["control", "variant"] as const,
  labels: { control: "No button (current)", variant: "Apply button" },
  // "running" assigns and tags; "paused" or "ended" shows control to everyone and stops tagging. Change it and deploy.
  status: "running" as "running" | "paused" | "ended",
  startedAt: "2026-12-24T00:00:00Z",
  // A two-week check for a large loss or gain (owner decision 2026-12-09): ~43 homepage sessions a day can't resolve
  // a small difference. No clear difference by then ships the variant (about 300 sessions per arm: only a swing of ~12 points or more on openedJob, baseline ~34%, is detectable).
  plannedEnd: "2027-01-07T00:00:00Z",
  variantShare: 0.5,
  // Only sessions that viewed this page count: the variant changes nothing elsewhere.
  exposurePath: "/",
  // The decision metric (lib/experiments/report.ts METRICS).
  primaryMetric: "openedJob",
};
export type ExperimentArm = typeof EXPERIMENT.arms[number];
export const EXPERIMENT_COOKIE = "ugc_exp";
export const REGION_COOKIE = "ugc_region";
export const EXPERIMENT_STORAGE_KEY = `ugc.exp.${EXPERIMENT.key}`;
export const EXPERIMENT_PREVIEW_KEY = "ugc.exp.preview";
const COOKIE_SECONDS = 180 * 86400;
const REGION_COOKIE_SECONDS = 86400;

export function isExperimentArm(value: unknown): value is ExperimentArm {
  return typeof value === "string" && (EXPERIMENT.arms as readonly string[]).includes(value);
}

function readCookie(headers: Headers, name: string) {
  return headers.get("cookie")?.split(";").map(item => item.trim()).find(item => item.startsWith(`${name}=`))?.slice(name.length + 1);
}

/** The arm a server request was exposed to, from the experiment cookie. */
export function requestArm(headers: Headers): ExperimentArm | null {
  if (EXPERIMENT.status !== "running") return null;
  const value = readCookie(headers, EXPERIMENT_COOKIE);
  if (!value) return null;
  const [key, arm] = decodeURIComponent(value).split(".");
  return key === EXPERIMENT.key && isExperimentArm(arm) ? arm : null;
}

/**
 * Adds the ugc_region cookie to a public HTML page where analytics is on by default, so the head script can assign
 * a first-time visitor before paint. Never in opt-in regions or with a privacy signal, and only when it is missing.
 * Added after the page cache, so cached copies never hold it.
 */
export function withRegionCookie(request: Request & { cf?: { country?: unknown } }, response: Response): Response {
  if (EXPERIMENT.status !== "running" || !response.headers.get("Content-Type")?.startsWith("text/html")) return response;
  if (request.headers.get("DNT") === "1" || request.headers.get("Sec-GPC") === "1") return response;
  // The same lookup as requestCountry (lib/analytics/model.ts), kept here so the Worker doesn't bundle the model.
  const country = request.headers.get("cf-ipcountry") || (typeof request.cf?.country === "string" ? request.cf.country : null);
  if (regionRule(country) !== "opt-out" || readCookie(request.headers, REGION_COOKIE) === "opt-out") return response;
  const headers = new Headers(response.headers);
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  headers.append("Set-Cookie", `${REGION_COOKIE}=opt-out; Path=/; Max-Age=${REGION_COOKIE_SECONDS}; SameSite=Lax${secure}`);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const j = JSON.stringify;
export const EXPERIMENT_SCRIPT = `(function(){var d=document.documentElement,K=${j(EXPERIMENT.key)},RUN=${j(EXPERIMENT.status === "running")},SHARE=${EXPERIMENT.variantShare},A=${j(EXPERIMENT_STORAGE_KEY)},C=${j(EXPERIMENT_COOKIE)},R=${j(REGION_COOKIE)},P=${j(EXPERIMENT_PREVIEW_KEY)},CK=${j(CONSENT_KEY)},RK=${j(REGION_KEY)};
function arm(v){return v==="control"||v==="variant"}
function region(){try{if(sessionStorage.getItem(RK)==="opt-out")return true}catch(e){}return document.cookie.split(";").some(function(c){return c.trim()===R+"=opt-out"})}
function ok(){try{if(navigator.doNotTrack==="1"||navigator.globalPrivacyControl)return false;var c=localStorage.getItem(CK);return c==="granted"||(c===null&&region())}catch(e){return false}}
function stored(){try{var v=localStorage.getItem(A);return arm(v)?v:null}catch(e){return null}}
function assign(){var v=stored();if(v)return v;v=Math.random()<SHARE?"variant":"control";try{localStorage.setItem(A,v)}catch(e){return null}return stored()}
function cookie(v){document.cookie=C+"="+(v?K+"."+v:"")+"; Path=/; Max-Age="+(v?${COOKIE_SECONDS}:0)+"; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"")}
function clear(){try{localStorage.removeItem(A)}catch(e){}cookie(null)}
var q=null;try{q=new URLSearchParams(location.search).get("exp")}catch(e){}
try{if(arm(q))sessionStorage.setItem(P,q);else if(q==="off")sessionStorage.removeItem(P)}catch(e){}
var pv=null;try{pv=sessionStorage.getItem(P)}catch(e){}
if(arm(pv)){d.setAttribute("data-exp-preview",pv);d.setAttribute("data-exp-view",pv)}
else if(RUN&&ok()){var v=assign();if(v){d.setAttribute("data-exp-arm",v);d.setAttribute("data-exp-view",v);cookie(v)}}
else if(!ok())clear();else cookie(null);
window.addEventListener("analytics-consent",function(){if(!ok()){clear();d.removeAttribute("data-exp-arm")}else if(RUN)assign()})})()`;
