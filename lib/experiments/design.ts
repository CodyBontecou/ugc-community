// Design experiment: the current "sunset" design (control) against the
// "glaze" design (a full light + dark skin, see app/globals.css).
//
// Privacy: only visitors who have opted in to analytics (and send no DNT/GPC
// signal) are assigned. Everyone else always sees control, and is never
// measured anyway. See docs/experiments.md.
//
// Assignment and exposure:
// - EXPERIMENT_SCRIPT runs inline in <head> of both page shells, after
//   THEME_SCRIPT and before first paint, so there is no flash and the edge
//   page cache needs no variant in its key.
// - A visitor is assigned once (50/50), stored in localStorage. Assignment made
//   when someone opts in mid-page takes effect from their next page load, so a
//   page never changes design under them.
// - On a page load where the visitor is exposed, <html data-exp-arm="..."> is
//   set, browser event batches carry that arm, and a cookie lets server
//   outcomes (profile saved, application sent, job submitted) carry it too.
// - ?design=glaze|control previews a design for this tab without counting;
//   ?design=off ends the preview.

export const DESIGN_EXPERIMENT = {
  key: "design-glaze-2026-12",
  arms: ["control", "glaze"] as const,
  // "running" assigns and tags; "paused" or "ended" shows control to everyone
  // and stops tagging. Change it and deploy.
  // Ended 2026-12-07 by the owner: the v3 redesign (TrustMRR-style rail, showcase and job pages) replaced both arms.
  status: "ended" as "running" | "paused" | "ended",
  startedAt: "2026-12-05T00:00:00Z",
  endedAt: "2026-12-07T00:00:00Z",
  glazeShare: 0.5,
};
export type DesignArm = typeof DESIGN_EXPERIMENT.arms[number];
export const EXPERIMENT_COOKIE = "ugc_exp";
export const EXPERIMENT_STORAGE_KEY = `ugc.exp.${DESIGN_EXPERIMENT.key}`;
export const DESIGN_PREVIEW_KEY = "ugc.design.preview";
const CONSENT_KEY = "ugc.analytics.consent";
const COOKIE_SECONDS = 180 * 86400;

export function isDesignArm(value: unknown): value is DesignArm {
  return typeof value === "string" && (DESIGN_EXPERIMENT.arms as readonly string[]).includes(value);
}

/** The arm a server request was exposed to, from the experiment cookie. */
export function requestArm(headers: Headers): DesignArm | null {
  if (DESIGN_EXPERIMENT.status !== "running") return null;
  const value = headers.get("cookie")?.split(";").map(item => item.trim()).find(item => item.startsWith(`${EXPERIMENT_COOKIE}=`))?.slice(EXPERIMENT_COOKIE.length + 1);
  if (!value) return null;
  const [key, arm] = decodeURIComponent(value).split(".");
  return key === DESIGN_EXPERIMENT.key && isDesignArm(arm) ? arm : null;
}

const j = JSON.stringify;
export const EXPERIMENT_SCRIPT = `(function(){var d=document.documentElement,K=${j(DESIGN_EXPERIMENT.key)},RUN=${j(DESIGN_EXPERIMENT.status === "running")},SHARE=${DESIGN_EXPERIMENT.glazeShare},A=${j(EXPERIMENT_STORAGE_KEY)},C=${j(EXPERIMENT_COOKIE)},P=${j(DESIGN_PREVIEW_KEY)},CK=${j(CONSENT_KEY)};
function ok(){try{return localStorage.getItem(CK)==="granted"&&navigator.doNotTrack!=="1"&&!navigator.globalPrivacyControl}catch(e){return false}}
function stored(){try{var v=localStorage.getItem(A);return v==="control"||v==="glaze"?v:null}catch(e){return null}}
function assign(){var v=stored();if(v)return v;v=Math.random()<SHARE?"glaze":"control";try{localStorage.setItem(A,v)}catch(e){return null}return stored()}
function cookie(v){document.cookie=C+"="+(v?K+"."+v:"")+"; Path=/; Max-Age="+(v?${COOKIE_SECONDS}:0)+"; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"")}
function clear(){try{localStorage.removeItem(A)}catch(e){}cookie(null)}
var q=null;try{q=new URLSearchParams(location.search).get("design")}catch(e){}
try{if(q==="glaze"||q==="control")sessionStorage.setItem(P,q);else if(q==="off")sessionStorage.removeItem(P)}catch(e){}
var pv=null;try{pv=sessionStorage.getItem(P)}catch(e){}
if(pv==="glaze"||pv==="control"){d.setAttribute("data-design-preview",pv);if(pv==="glaze")d.setAttribute("data-design","glaze")}
else if(RUN&&ok()){var v=assign();if(v){d.setAttribute("data-exp-arm",v);cookie(v);if(v==="glaze")d.setAttribute("data-design","glaze")}}
else if(!ok())clear();else cookie(null);
window.addEventListener("analytics-consent",function(){if(!ok()){clear();d.removeAttribute("data-exp-arm")}else if(RUN)assign()})})()`;
