"use client";
import { useEffect } from "react";

/**
 * The public pages' small scripts on Next pages (the Worker's pages load the same from lib/public-site/browser.ts):
 * select menus that apply on change, the email box, in-place email sign-ups, and "Dashboard" for "Log in" when signed in.
 */
export function ShowcaseScript() {
  useEffect(() => {
    const change = (event: Event) => { const form = event.target instanceof HTMLSelectElement ? event.target.closest<HTMLFormElement>("form[data-autosubmit]") : null; if (form) form.requestSubmit(); };
    document.addEventListener("change", change);
    if (document.querySelector("[data-report-job]")) void import("@/lib/job-board/report-job-enhance").then(({ installReportJob }) => installReportJob());
    if (document.querySelector("dialog[data-email-modal]")) void import("@/lib/public-site/email-modal").then(({ installEmailModal }) => installEmailModal());
    if (document.querySelector("form[data-email-signup]")) void import("@/lib/email-list/enhance").then(({ installEmailSignups }) => installEmailSignups());
    void import("@/lib/public-site/account-link").then(({ showAccountLink }) => showAccountLink());
    return () => document.removeEventListener("change", change);
  }, []);
  return null;
}
