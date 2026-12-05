// Light / dark / system theme.
//
// THEME_SCRIPT runs inline in <head> of both page shells (app/layout.tsx and the
// public-site Worker document), before first paint, so there is no flash.
// It resolves the stored choice to data-theme="light|dark" on <html>, keeps
// data-theme-pref="light|dark|system", follows the OS setting while the choice
// is "system", and handles clicks on [data-theme-choice] buttons anywhere on the
// page. That last part lets the switch work on the static public pages, which
// are not hydrated by React. It also owns the page's only theme-color meta, so
// the browser chrome matches the chosen theme rather than the OS setting.

export const THEME_KEY = "ugc.theme";
export const THEME_EVENT = "ugc-theme";
export type ThemePreference = "light" | "dark" | "system";

const THEME_COLORS = { light: "#FFF5F3", dark: "#1C1714" };

export const THEME_SCRIPT = `(function(){var d=document.documentElement,k=${JSON.stringify(THEME_KEY)},m=window.matchMedia("(prefers-color-scheme: dark)");
function pref(){try{var v=localStorage.getItem(k);return v==="light"||v==="dark"?v:"system"}catch(e){return "system"}}
function apply(){var p=pref(),t=p==="system"?(m.matches?"dark":"light"):p;d.setAttribute("data-theme",t);d.setAttribute("data-theme-pref",p);
var c=t==="dark"?${JSON.stringify(THEME_COLORS.dark)}:${JSON.stringify(THEME_COLORS.light)};var tc=document.getElementById("theme-color");if(!tc){tc=document.createElement("meta");tc.id="theme-color";tc.name="theme-color";document.head.appendChild(tc)}tc.setAttribute("content",c);
document.querySelectorAll("[data-theme-choice]").forEach(function(b){if(!b.closest("[data-theme-react]"))b.setAttribute("aria-pressed",String(b.getAttribute("data-theme-choice")===p))});
window.dispatchEvent(new Event(${JSON.stringify(THEME_EVENT)}))}
apply();
if(m.addEventListener)m.addEventListener("change",apply);
window.addEventListener("storage",function(e){if(e.key===k)apply()});
document.addEventListener("DOMContentLoaded",apply);
document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-theme-choice]");if(!b)return;var v=b.getAttribute("data-theme-choice");
try{if(v==="light"||v==="dark")localStorage.setItem(k,v);else localStorage.removeItem(k)}catch(_){}apply()})})()`;
