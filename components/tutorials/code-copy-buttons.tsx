"use client";

import { useEffect } from "react";

/** Wires up the copy buttons in build-time rendered tutorial HTML. */
export function CodeCopyButtons() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLButtonElement>("button[data-copy-code]");
      const code = button?.parentElement?.querySelector("pre code")?.textContent;
      if (!button || code == null) return;
      navigator.clipboard?.writeText(code).then(() => {
        button.setAttribute("aria-label", "Copied");
        setTimeout(() => button.setAttribute("aria-label", "Copy code"), 2000);
      }).catch(() => {});
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
