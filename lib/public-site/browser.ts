import { clearTracking, promptNeeded, resolveRegion, setTrackingConsent, trackingAllowed } from "../analytics/client";
let stop: (() => void) | undefined;
let prompt: HTMLElement | null = null;
let generation = 0;
async function update() {
  const current = ++generation;
  if (prompt) prompt.hidden = !promptNeeded();
  stop?.(); stop = undefined;
  if (!trackingAllowed()) { clearTracking(); return; }
  const { observePage } = await import("../analytics/observe-page");
  if (current === generation && trackingAllowed()) stop = observePage(location.pathname, location.search.slice(1));
}
// React hoists this async module into <head>. Loaded from cache, it can run
// before the body is parsed, when the prompt and its buttons don't exist yet,
// so set up only once the DOM is ready.
function start() {
  prompt = document.querySelector<HTMLElement>(".analytics-consent-prompt");
  document.querySelectorAll<HTMLButtonElement>("[data-consent]").forEach(button => button.addEventListener("click", () => setTrackingConsent(button.dataset.consent === "granted")));
  window.addEventListener("analytics-consent", () => void update());
  window.addEventListener("pageshow", event => { if (event.persisted) void update(); });
  window.addEventListener("storage", () => void update());
  void update();
  void resolveRegion(); // Answers once per tab, then fires analytics-consent, which calls update().
  // The feed's filter menus are <details>: close the others when one opens, and all of them on Escape or an outside click.
  const menus = () => document.querySelectorAll<HTMLDetailsElement>("details[data-menu][open]");
  document.addEventListener("click", event => menus().forEach(menu => { if (!menu.contains(event.target as Node)) menu.open = false; }));
  document.addEventListener("keydown", event => { if (event.key === "Escape") menus().forEach(menu => { menu.open = false; menu.querySelector("summary")?.focus(); }); });
  // The job feed's filters, sort and pages swap the feed in place instead of reloading the page.
  if (document.querySelector("#jobs")) void import("./feed-enhance").then(({ installFeedFiltering }) => installFeedFiltering(() => void update()));
  // Select menus in a form[data-autosubmit] (the homepage table) apply as soon as they change.
  document.addEventListener("change", event => { const form = event.target instanceof HTMLSelectElement ? event.target.closest<HTMLFormElement>("form[data-autosubmit]") : null; if (form) form.requestSubmit(); });
  // The email box opens once the visitor scrolls into the job list.
  if (document.querySelector("dialog[data-email-modal]")) void import("./email-modal").then(({ installEmailModal }) => installEmailModal());
  // Job pages: the Apply dialog, Share, and the "Report this listing" form.
  if (document.querySelector("[data-open-dialog], [data-share]")) void import("./dialogs").then(({ installDialogs }) => installDialogs());
  // Creator profiles: the portfolio's format filter and the Report buttons.
  if (document.querySelector("[data-portfolio-format], [data-community-report]")) void import("./profile-enhance").then(({ installProfile }) => installProfile());
  if (document.querySelector("[data-report-job]")) void import("../job-board/report-job-enhance").then(({ installReportJob }) => installReportJob());
  // The Monday jobs sign-up posts as a plain form until this loads, then stays on the page.
  if (document.querySelector("form[data-email-signup]")) void import("../email-list/enhance").then(({ installEmailSignups }) => installEmailSignups());
  void import("./account-link").then(({ showAccountLink }) => showAccountLink());
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
