"use client";
import { useEffect } from "react";

/** Starts the rail's card flips and the email box on Next pages (the Worker's pages load them from browser.ts). */
export function ShowcaseScript() {
  useEffect(() => {
    void import("@/lib/public-site/rail").then(({ installRails }) => installRails());
    if (document.querySelector("dialog[data-email-modal]")) void import("@/lib/public-site/email-modal").then(({ installEmailModal }) => installEmailModal());
  }, []);
  return null;
}
