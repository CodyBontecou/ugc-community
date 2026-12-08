// The homepage's Jobs / Creators toggle.
//
// HOME_VIEW_SCRIPT runs inline in <head> of both page shells (app/layout.tsx and the public-site Worker document),
// like THEME_SCRIPT, so a returning visitor sees the view they picked last, with no flash. It sets
// data-home-view="jobs|creators" on <html>, and CSS in app/globals.css shows the matching [data-home-panel] and
// marks the matching [data-home-view-choice] button. The choice is kept in localStorage, not a cookie: the homepage
// HTML is shared from the edge cache (lib/performance/public-page-cache.ts), so the server can't render per visitor.
// /?view=creators opens (and remembers) a view from a link. Clicks are handled by a document listener, so the
// toggle works on the static Worker page, which React never hydrates. The card rows above the table change height
// between the views, so after a click the page scrolls by that change, instantly (the site scrolls smoothly by
// default, which would animate the fix into a visible jump): the pressed tab stays under the pointer.

export const HOME_VIEW_KEY = "ugc.homeView";
export const HOME_VIEWS = ["jobs", "creators"] as const;
export type HomeView = (typeof HOME_VIEWS)[number];

export const HOME_VIEW_SCRIPT = `(function(){var d=document.documentElement,k=${JSON.stringify(HOME_VIEW_KEY)};
function ok(v){return v==="jobs"||v==="creators"}
function read(){try{var q=new URLSearchParams(location.search).get("view");if(ok(q)){localStorage.setItem(k,q);return q}var v=localStorage.getItem(k);return ok(v)?v:"jobs"}catch(e){return "jobs"}}
function apply(v){d.setAttribute("data-home-view",v);document.querySelectorAll("[data-home-view-choice]").forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-home-view-choice")===v))})}
apply(read());
document.addEventListener("DOMContentLoaded",function(){apply(d.getAttribute("data-home-view")||"jobs")});
window.addEventListener("storage",function(e){if(e.key===k)apply(ok(e.newValue)?e.newValue:"jobs")});
document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-home-view-choice]");if(!b)return;var v=b.getAttribute("data-home-view-choice");if(!ok(v))return;
try{localStorage.setItem(k,v)}catch(_){}var top=b.getBoundingClientRect().top;apply(v);var moved=b.getBoundingClientRect().top-top;if(moved)window.scrollBy({top:moved,behavior:"instant"})})})()`;
