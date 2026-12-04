"use client";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { FEATURED_DAYS, FEATURED_PRICE_LABEL } from "@/lib/job-board/featured-terms";

// Sends the owner to Stripe Checkout for the featured-listing upgrade.
export function FeatureButton({ jobId, className = "" }: { jobId: string; className?: string }) {
  const [state, setState] = useState<"idle" | "loading">("idle"), [error, setError] = useState("");
  async function start() {
    setState("loading"); setError("");
    try {
      const response = await fetch("/api/job-board/featured", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not start checkout");
      window.location.assign(result.url);
    } catch (error) { setState("idle"); setError(error instanceof Error ? error.message : "Please try again"); }
  }
  return <span className={`inline-flex flex-col items-start gap-2 ${className}`}>
    <button type="button" onClick={start} disabled={state === "loading"} className="primary-action inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2 text-sm font-medium text-white disabled:opacity-50">
      <Sparkles size={15} aria-hidden="true" />{state === "loading" ? "Opening checkout…" : `Feature for ${FEATURED_PRICE_LABEL} · ${FEATURED_DAYS} days`}
    </button>
    {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
  </span>;
}
