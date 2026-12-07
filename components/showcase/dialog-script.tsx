"use client";
import { useEffect } from "react";

/**
 * Links with data-open-dialog="<id>" open that <dialog> instead of navigating (their href is the no-script fallback).
 * A click on the backdrop closes it. Data-share buttons copy the page link, or open the system share sheet on phones.
 */
export function DialogScript() {
  useEffect(() => {
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      const opener = target?.closest<HTMLElement>("[data-open-dialog]");
      const dialog = opener ? document.getElementById(opener.dataset.openDialog || "") : null;
      if (opener && dialog instanceof HTMLDialogElement && typeof dialog.showModal === "function") {
        event.preventDefault();
        dialog.showModal();
        return;
      }
      if (target instanceof HTMLDialogElement && target.open && target.hasAttribute("data-backdrop-close")) target.close();
      const share = target?.closest<HTMLButtonElement>("[data-share]");
      if (share) {
        const url = location.origin + location.pathname, title = document.title;
        if (navigator.share && matchMedia("(pointer: coarse)").matches) { void navigator.share({ title, url }).catch(() => {}); return; }
        void navigator.clipboard?.writeText(url).then(() => {
          const label = share.querySelector("[data-share-label]");
          if (!label) return;
          const before = label.textContent;
          label.textContent = "Link copied";
          setTimeout(() => { label.textContent = before; }, 2000);
        });
      }
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);
  return null;
}
