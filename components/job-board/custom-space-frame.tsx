"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SPACE_LIMITS, SPACE_MESSAGE, SPACE_SANDBOX, spaceDocument } from "@/lib/job-board/profile-space";
import type { VideoMap } from "@/lib/job-board/space-video";

// lib/theme.ts keeps the chosen theme in <html data-theme>. Follow it, including changes from the theme switcher.
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
const siteTheme = () => document.documentElement.dataset.theme === "dark" ? "dark" as const : "light" as const;
const noSubscription = () => () => {};

/**
 * A creator's custom space, isolated in a sandboxed iframe with an opaque origin. Only our height reporter runs
 * inside it (by CSP nonce), and the frame grows to fit what it reports. Rendered in the browser only, so each page
 * view gets its own nonce. See lib/job-board/profile-space.ts.
 */
export function CustomSpaceFrame({ title, html, css, videos = {} }: { title: string; html: string; css: string; videos?: VideoMap }) {
  const theme = useSyncExternalStore(subscribeTheme, siteTheme, () => "light" as const);
  const mounted = useSyncExternalStore(noSubscription, () => true, () => false);
  const [nonce] = useState(() => crypto.randomUUID().replace(/-/g, ""));
  const [height, setHeight] = useState(240);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      // Only this frame's own window, and only a number: nothing else from inside the space is trusted.
      if (event.source !== frame.current?.contentWindow || event.data?.type !== SPACE_MESSAGE) return;
      const next = Number(event.data.height);
      if (Number.isFinite(next)) setHeight(Math.min(SPACE_LIMITS.maxHeight, Math.max(SPACE_LIMITS.minHeight, Math.ceil(next))));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  if (!mounted) return <div aria-hidden="true" style={{ height }} />;
  return <iframe ref={frame} title={title} srcDoc={spaceDocument(html, css, theme, nonce, { origin: window.location.origin, videos })} sandbox={SPACE_SANDBOX} referrerPolicy="no-referrer"
    style={{ height }} className="block w-full border-0 bg-transparent" />;
}
