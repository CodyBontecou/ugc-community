"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";
import { canFeature, extendedClosing, featurePhase, listingPhase, type ListingFacts } from "@/lib/job-board/listing-state";
import { FeatureButton } from "./feature-button";

export const smallButton = "inline-flex h-9 items-center justify-center gap-1.5 rounded-[6px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-60";

type Job = ListingFacts & { id: string; title: string; inboxOffer?: string | null; editStatus?: string | null };

/**
 * What the poster can do next with one listing: close it early, extend it, or post it again. A listing in review can be
 * edited, withdrawn or featured from here; a live one has the offer in its report (listing-offer.tsx).
 * Close early and Withdraw ask for a second click instead of a browser dialog.
 */
export function ListingActions({ job, now, analyticsHref, openOffer = false }: { job: Job; now: string; analyticsHref?: string; openOffer?: boolean }) {
  const router = useRouter();
  const phase = listingPhase(job, now);
  const [busy, setBusy] = useState<"" | "close" | "extend" | "withdraw">(""), [error, setError] = useState("");
  const [confirmClose, setConfirmClose] = useState(false), [offer, setOffer] = useState(openOffer);
  const featurable = phase === "review" && canFeature(job, now), extendable = phase === "closing" && Boolean(extendedClosing(job, now));

  async function act(action: "close" | "extend" | "withdraw") {
    setBusy(action); setError("");
    try {
      const response = await fetch(`/api/job-board/listings/${encodeURIComponent(job.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      setConfirmClose(false);
      router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Something went wrong. Please try again."); }
    finally { setBusy(""); }
  }

  return <div className="flex flex-col gap-3">
    <div className="flex flex-wrap gap-1.5">
      {extendable && <button type="button" className={smallButton} disabled={Boolean(busy)} onClick={() => act("extend")}>{busy === "extend" && <LoaderCircle size={14} aria-hidden="true" className="motion-safe:animate-spin" />}Extend 2 weeks</button>}
      {analyticsHref && phase !== "review" && phase !== "changes" && phase !== "rejected" && <Link href={analyticsHref} className={smallButton}>Analytics</Link>}
      {(phase === "live" || phase === "closing") && <Link href={`/jobs/${encodeURIComponent(job.id)}`} className={smallButton}>View in feed</Link>}
      {(phase === "live" || phase === "closing") && <Link href={`/post-job?edit=${encodeURIComponent(job.id)}`} data-testid="edit-listing" className={smallButton}>{job.editStatus === "needs_changes" ? "Answer our questions" : job.editStatus === "pending_review" ? "Edit your changes" : "Edit listing"}</Link>}
      {phase === "review" && <Link href={`/post-job?edit=${encodeURIComponent(job.id)}`} data-testid="edit-listing" className={smallButton}>Edit</Link>}
      {featurable && <button type="button" className={smallButton} aria-expanded={offer} onClick={() => setOffer(open => !open)}>Feature it</button>}
      {phase === "closed" && <Link href={`/post-job?from=${encodeURIComponent(job.id)}`} className={smallButton}>Post it again</Link>}
      {phase === "changes" && <Link href={`/post-job?from=${encodeURIComponent(job.id)}`} className={smallButton}>Update your listing</Link>}
      {phase === "rejected" && <Link href={`/post-job?from=${encodeURIComponent(job.id)}`} className={smallButton}>Edit and resubmit</Link>}
      {phase === "unavailable" && <button type="button" className={smallButton} onClick={() => router.refresh()}>Try again</button>}
      {(phase === "live" || phase === "closing") && !confirmClose && <button type="button" className={smallButton} disabled={Boolean(busy)} onClick={() => setConfirmClose(true)}>Close early</button>}
      {phase === "review" && !confirmClose && <button type="button" data-testid="withdraw-listing" className={smallButton} disabled={Boolean(busy)} onClick={() => setConfirmClose(true)}>Withdraw</button>}
    </div>
    {confirmClose && phase === "review" && <Confirm label="Withdraw this listing" yes="Withdraw it" no="Keep it in review" busy={busy === "withdraw"} onYes={() => act("withdraw")} onNo={() => setConfirmClose(false)}>
      It leaves the review queue and won’t be published. You can post it again later.{featurePhase(job, now) === "pending" ? " Your Featured payment is refunded in full." : featurePhase(job, now) === "active" ? " Featuring stops too and isn’t refunded." : ""}
    </Confirm>}
    {confirmClose && (phase === "live" || phase === "closing") && <Confirm label="Close this listing early" yes="Close it now" no="Keep it open" busy={busy === "close"} onYes={() => act("close")} onNo={() => setConfirmClose(false)}>
      It leaves the feed now and creators can’t apply any more.{job.featuredUntil && job.featuredUntil > now ? " Featuring stops too and isn’t refunded." : ""}
    </Confirm>}
    {error && <p role="alert" className="flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{error}</p>}
    {offer && featurable && <div className="rounded-[12px] border border-field-line bg-surface p-[22px]"><FeatureButton jobId={job.id} title={job.title} inboxEmail={job.inboxOffer} /></div>}
  </div>;
}

function Confirm({ label, yes, no, busy, onYes, onNo, children }: { label: string; yes: string; no: string; busy: boolean; onYes: () => void; onNo: () => void; children: ReactNode }) {
  return <div role="group" aria-label={label} className="rounded-[8px] border border-[#F6DDA8] bg-[#FFF8EC] p-3.5 text-sm text-[#7A4A00] dark:border-[#5A4520] dark:bg-[#2E2410] dark:text-[#FCD34D]">
    <p className="mb-2.5">{children}</p>
    <span className="flex flex-wrap gap-1.5">
      <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-ink px-3 text-[13px] font-medium text-on-ink hover:bg-ink-hover disabled:opacity-60" disabled={busy} onClick={onYes}>{busy && <LoaderCircle size={14} aria-hidden="true" className="motion-safe:animate-spin" />}{yes}</button>
      <button type="button" className={smallButton} onClick={onNo}>{no}</button>
    </span>
  </div>;
}
