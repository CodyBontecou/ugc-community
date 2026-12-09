"use client";
import { useEffect } from "react";

/** Starts the rail's card flips and the email box on Next pages (the Worker's pages load them from browser.ts). */
export function ShowcaseScript() {
  useEffect(() => {
    void import("@/lib/public-site/rail").then(({ installRails }) => installRails());
    const change = (event: Event) => { const form = event.target instanceof HTMLSelectElement ? event.target.closest<HTMLFormElement>("form[data-autosubmit]") : null; if (form) form.requestSubmit(); };
    document.addEventListener("change", change);
    if (document.querySelector("[data-report-job]")) void import("@/lib/job-board/report-job-enhance").then(({ installReportJob }) => installReportJob());
    if (document.querySelector("dialog[data-email-modal]")) void import("@/lib/public-site/email-modal").then(({ installEmailModal }) => installEmailModal());
    return () => document.removeEventListener("change", change);
  }, []);
  return null;
}
