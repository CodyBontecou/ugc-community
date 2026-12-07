// Browser-safe: the pay slider's live label, as an inline script. The feed is plain HTML on the public Worker and a
// server component on the Next tag pages, neither of which hydrates PayRange (components/job-board/feed-view.tsx),
// so a delegated listener keeps the thumbs from crossing and the label and filled track in step while dragging.
// Rendered inline in the feed and in app/layout.tsx; the flag makes repeats harmless.
import { PAY_STOPS } from "./pay";

export const PAY_RANGE_SCRIPT = `(function(){if(window.__payRange)return;window.__payRange=1;var S=${JSON.stringify(PAY_STOPS)},T=S.length-1;
function d(v){return "$"+v.toLocaleString("en-US")}
function label(lo,hi){var a=S[lo],b=hi===T||hi===0?null:S[hi];if(a&&b!==null)return a===b?d(a)+" per video":d(a)+"\\u2013"+d(b)+" per video";if(a)return d(a)+"+ per video";if(b!==null)return "Up to "+d(b)+" per video";return "Any amount"}
document.addEventListener("input",function(e){var t=e.target;if(!t||!t.matches||!t.matches("[data-pay-range] input[type=range]"))return;
var r=t.closest("[data-pay-range]"),i=r.querySelectorAll("input[type=range]"),mn=i[0],mx=i[1];if(!mn||!mx)return;
if(+mn.value>+mx.value){if(t===mn)mn.value=mx.value;else mx.value=mn.value}
var lo=+mn.value,hi=+mx.value;r.style.setProperty("--lo",lo/T*100+"%");r.style.setProperty("--hi",hi/T*100+"%");mn.style.zIndex=lo>T/2?"2":"";
mn.setAttribute("aria-valuetext",d(S[lo]));mx.setAttribute("aria-valuetext",hi===T?"$10,000 or more":d(S[hi]));
var o=r.closest("fieldset");o=o&&o.querySelector("[data-pay-output]");if(o)o.textContent=label(lo,hi)})})()`;
