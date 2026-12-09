import { analyticsPath, creatorProfilePage, type EventProperties } from "./browser";
import { observeListingImpressions, rowPlacement } from "./impressions";
import { track, flush } from "./client";
import { observeRailImpressions, railLink, type RailSighting } from "./rail-impressions";
function formType(path: string, form: HTMLFormElement): EventProperties["form"] {
  if (form.getAttribute("role") === "search") return "search";
  if (form.hasAttribute("data-email-signup")) return "email";
  if (path === "/apply-profile") return "profile";
  if (path === "/post-job") return "job";
  if (/^\/jobs\/[^/]+\/apply$/.test(path)) return "application";
  if (path === "/sign-in" || path === "/sign-up" || path === "/contact") return path.slice(1) as "sign-in" | "sign-up" | "contact";
}
export function observePage(pathname: string, query: string) {
  if (!analyticsPath(pathname)) return () => {};
  void import("./vitals").then(({ observeVitals }) => observeVitals());
    track("page_view");
    // A public creator profile counts as a view of that creator, unless the creator is looking at their own page
    // (the page marks that with data-analytics-own-profile).
    const creator = creatorProfilePage(pathname);
    if (creator && !document.querySelector("[data-analytics-own-profile]")) track("creator_profile_view", { creator: creator.slug, creatorPage: creator.page });
    if (["/", "/jobs"].includes(pathname)) {
      const search = new URLSearchParams(query);
      if (["q", "pay", "page"].some(key => search.has(key))) {
        const pay = search.get("pay") || "all";
        track("job_search", { hasQuery: Boolean(search.get("q")), pay: ["cash", "mixed", "gifted_or_unpaid", "affiliate", "performance_only", "unspecified", "all"].includes(pay) ? pay as EventProperties["pay"] : "other", page: Math.min(10000, Math.max(1, Math.floor(Number(search.get("page")) || 1))) });
      }
    }
    // A job's own page is its full brief: count it as a brief view of that job.
    const jobPage = pathname.match(/^\/jobs\/([a-zA-Z0-9-]+)$/)?.[1];
    // Monday email rows link with utm_content=featured or utm_content=listing (lib/email-list/emails.ts).
    const emailSlot = new URLSearchParams(query).get("utm_content");
    if (jobPage) track("job_brief_open", { jobId: jobPage, ...(emailSlot === "featured" || emailSlot === "listing" ? { featured: emailSlot === "featured" } : {}) });
    const stopImpressions = ["/", "/jobs"].includes(pathname)
      ? observeListingImpressions((jobId, placement) => track("job_impression", { jobId, ...placement }, pathname))
      : () => {};
    const railProps = ({ rail, jobId }: RailSighting) => jobId ? { rail, featured: true, jobId } : { rail, featured: false };
    const stopRails = observeRailImpressions(sighting => track("rail_impression", railProps(sighting), pathname));
    let activeSeconds = 0;
    const depths = new Set<number>();
    const started = new WeakSet<HTMLFormElement>();
    const clicked = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const target = event.target.closest("a,button");
      if (!target || target.closest("[data-analytics-ignore]")) return;
      const controls = target.getAttribute("aria-controls");
      if (controls?.startsWith("job-details-") && target.getAttribute("aria-expanded") === "false") {
        track("job_brief_open", { jobId: controls.slice("job-details-".length) });
        return;
      }
      if (target instanceof HTMLAnchorElement) {
        // Rail cards and strip chips: a paid listing's card or "+ Advertise". Counted as a rail click, not a feed open.
        const rail = railLink(target, location.origin);
        if (rail) { track("rail_click", railProps(rail)); void flush(true); return; }
        const url = new URL(target.href, location.origin);
        const row = target.closest("[data-analytics-job-id]");
        const jobId = row?.getAttribute("data-analytics-job-id")
          || pathname.match(/^\/jobs\/([^/]+)\/apply$/)?.[1];
        const emailApply = url.origin === location.origin && /^\/jobs\/[^/]+\/apply$/.test(url.pathname);
        // Outbound Apply buttons go through /go/<jobId> (counted on the server), then on to the brand's site.
        const outbound = url.origin !== location.origin || (url.origin === location.origin && url.pathname === `/go/${jobId}`);
        if (jobId && url.origin === location.origin && url.pathname === `/jobs/${jobId}`) {
          // Feed rows open the full brief on its own page. The click carries the row's placement (Featured, rank).
          track("job_brief_open", { jobId, ...rowPlacement(row) });
        } else if (jobId && (emailApply || outbound)) {
          track("apply_click", { jobId, destination: emailApply ? "email" : "external" });
        } else if (url.origin === location.origin) {
          const destination = url.pathname === "/apply-profile" ? "profile" : url.pathname === "/jobs" || url.pathname === "/" ? "jobs" : ["/post-job", "/sign-in", "/sign-up"].includes(url.pathname) ? url.pathname.slice(1) as "post-job" | "sign-in" | "sign-up" : "other";
          track("navigation_click", { destination });
        }
        void flush(true);
      }
    };
    const disclosure = (event: Event) => {
      if (!(event.target instanceof HTMLDetailsElement) || !event.target.open) return;
      const jobId = event.target.closest("[data-analytics-job-id]")?.getAttribute("data-analytics-job-id");
      if (jobId) track("job_brief_open", { jobId });
    };
    const focus = (event: FocusEvent) => {
      const form = event.target instanceof Element ? event.target.closest("form") : null;
      if (!form || started.has(form)) return;
      const type = formType(pathname, form);
      if (type) { started.add(form); track("form_start", { form: type }); }
    };
    const submit = (event: SubmitEvent) => {
      if (!(event.target instanceof HTMLFormElement)) return;
      const form = formType(pathname, event.target);
      if (form) { track("form_submit", { form }); void flush(true); }
    };
    // form_error counts errors a visitor was shown, with the fields involved. An alert counts when it is visible
    // with a message, and again when its message changes. Hidden placeholders (the email form keeps an empty one)
    // and alerts that belong to no form don't count.
    const shown = new WeakMap<Element, string>();
    const invalidFields = (form: HTMLFormElement) => [...new Set([...form.querySelectorAll("[aria-invalid='true'][name]")]
      .map(field => field.getAttribute("name")!).filter(name => /^[a-zA-Z0-9_.-]{1,60}$/.test(name)))].slice(0, 20);
    const formError = (form: HTMLFormElement, type: NonNullable<EventProperties["form"]>, fields: string[]) =>
      track("form_error", fields.length ? { form: type, fields } : { form: type });
    const observeErrors = () => {
      // An error summary shown above its form names the form with data-analytics-form="<form id>".
      document.querySelectorAll("form [role='alert'], [role='alert'][data-analytics-form]").forEach(element => {
        const message = element.closest("[hidden]") ? "" : (element.textContent || "").trim();
        if (message === (shown.get(element) || "")) return;
        shown.set(element, message);
        if (!message) return;
        const linked = document.getElementById(element.getAttribute("data-analytics-form") || "");
        const form = element.closest("form") || (linked instanceof HTMLFormElement ? linked : null);
        const type = form && formType(pathname, form);
        if (form && type) formError(form, type, invalidFields(form));
      });
    };
    const observer = new MutationObserver(observeErrors);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
    // The browser's own validation on submit fires one "invalid" event per bad field: report them as one error.
    // Forms with noValidate check fields themselves (checkValidity() also fires "invalid", on every keystroke in
    // /post-job) and show their errors as alerts, so their "invalid" events are not errors a visitor saw.
    const pending = new Map<HTMLFormElement, Set<string>>();
    const invalid = (event: Event) => {
      const form = event.target instanceof Element ? event.target.closest("form") : null;
      if (!form || form.noValidate) return;
      const type = formType(pathname, form);
      if (!type) return;
      const name = event.target instanceof Element ? event.target.getAttribute("name") : null;
      if (!pending.has(form)) {
        pending.set(form, new Set());
        setTimeout(() => {
          const fields = [...pending.get(form) || []].filter(field => /^[a-zA-Z0-9_.-]{1,60}$/.test(field)).slice(0, 20);
          pending.delete(form);
          formError(form, type, fields);
        }, 0);
      }
      if (name) pending.get(form)!.add(name);
    };
    const tick = () => {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      if (++activeSeconds >= 15) { track("page_engagement", { seconds: activeSeconds }, pathname); activeSeconds = 0; }
      const height = document.documentElement.scrollHeight;
      const percent = Math.min(100, Math.round((window.scrollY + window.innerHeight) / height * 100));
      for (const depth of [25, 50, 75, 100] as const) if (percent >= depth && !depths.has(depth)) {
        depths.add(depth); track("scroll_depth", { depth });
      }
    };
    const hide = () => {
      if (document.visibilityState === "hidden") {
        if (activeSeconds) { track("page_engagement", { seconds: activeSeconds }, pathname); activeSeconds = 0; }
        void flush(true);
      }
    };
    const timer = setInterval(tick, 1000), sender = setInterval(() => void flush(), 5000);
    document.addEventListener("invalid", invalid, true);
    document.addEventListener("toggle", disclosure, true);
    document.addEventListener("click", clicked, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("submit", submit, true);
    document.addEventListener("visibilitychange", hide);
    const leave = () => { if (activeSeconds) { track("page_engagement", { seconds: activeSeconds }, pathname); activeSeconds = 0; } void flush(true); };
    window.addEventListener("pagehide", leave);
    return () => {
      if (activeSeconds) track("page_engagement", { seconds: activeSeconds }, pathname);
      void flush(true);
      clearInterval(timer); clearInterval(sender);
      observer.disconnect();
      stopImpressions();
      stopRails();
      document.removeEventListener("invalid", invalid, true);
      document.removeEventListener("toggle", disclosure, true);
      document.removeEventListener("click", clicked, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("submit", submit, true);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", leave);
    };

}
