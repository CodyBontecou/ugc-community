"use client";
import { ArrowUpToLine, Highlighter } from "lucide-react";
import { useState } from "react";
import { priceLabel } from "@/lib/job-board/featured-terms";
import { UPGRADES, type UpgradeKind } from "@/lib/job-board/upgrade-terms";

// Sends the owner to Stripe Checkout for a paid add-on (highlight or auto-bump). Fixed prices.
export function UpgradeButton({ jobId, kind, className = "" }: { jobId: string; kind: UpgradeKind; className?: string }) {
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const terms = UPGRADES[kind], Icon = kind === "bump" ? ArrowUpToLine : Highlighter;
  async function start() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/job-board/upgrades", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, kind }) });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not start checkout");
      window.location.assign(result.url);
    } catch (error) { setLoading(false); setError(error instanceof Error ? error.message : "Please try again"); }
  }
  return <span className={`inline-flex flex-col items-start gap-1.5 ${className}`}>
    <button type="button" onClick={start} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 py-2 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50">
      <Icon size={15} aria-hidden="true" />{loading ? "Opening checkout…" : `${terms.name} · ${priceLabel(terms.cents)} for ${terms.days} days`}
    </button>
    <span className="text-xs text-warm-gray-600">{terms.pitch}.</span>
    {error && <span role="alert" className="text-xs text-[#A51D26] dark:text-[#FF8A8F]">{error}</span>}
  </span>;
}
