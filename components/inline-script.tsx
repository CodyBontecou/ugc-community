"use client";
import type { ScriptHTMLAttributes } from "react";

type Props = Omit<ScriptHTMLAttributes<HTMLScriptElement>, "dangerouslySetInnerHTML" | "children"> & { html?: string; "data-cf-beacon"?: string };

/**
 * A <script> that runs from the server's HTML, as a plain <script> does, without React 19's dev error
 * ("Encountered a script tag while rendering React component").
 * React never runs a script it creates in the browser, and logs that error whenever it creates an executable one:
 * after a client navigation, when Fast Refresh remounts the root layout, or when it re-renders the page to recover from
 * a hydration error. So in the browser this renders the same element as an inert data block (type text/plain).
 * Hydration keeps the server's element, which has already run; suppressHydrationWarning covers the type difference.
 */
export function InlineScript({ html, type, ...props }: Props) {
  return <script {...props} type={typeof window === "undefined" ? type : "text/plain"} suppressHydrationWarning
    dangerouslySetInnerHTML={html === undefined ? undefined : { __html: html }} />;
}
