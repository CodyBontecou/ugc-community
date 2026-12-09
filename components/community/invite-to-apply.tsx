"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import type { InvitableListing } from "@/lib/job-board/invites";

const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold disabled:opacity-50";

/**
 * "Invite to apply" on a listed creator's public page, for a signed-in brand with a live listing. The creator gets one
 * email from ugc.community; the brand never sees their address. Shown in place of "Post a free job".
 */
export function InviteToApply({ creatorSlug, firstName, listings }: { creatorSlug: string; firstName: string; listings: InvitableListing[] }) {
  const open = listings.filter(listing => !listing.invited && !listing.applied && listing.invitesLeft > 0);
  const [jobId, setJobId] = useState(open[0]?.id ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [message, setMessage] = useState("");
  const chosen = listings.find(listing => listing.id === jobId);

  async function invite() {
    setState("sending"); setMessage("");
    try {
      const response = await fetch("/api/job-board/invites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ creatorSlug, jobId }) });
      const result = await response.json().catch(() => ({})) as { error?: string; queued?: boolean; invitesLeft?: number };
      if (!response.ok) { setMessage(result.error || "Could not send the invite. Please try again."); setState("failed"); return; }
      setMessage(result.queued ? `${firstName} already got a few invites this week, so yours goes out in a few days.` : `${firstName} gets an email from us within a few minutes.`);
      setState("sent");
    } catch { setMessage("Could not send the invite. Please try again."); setState("failed"); }
  }

  if (state === "sent") return <div role="status" className="rounded-[10px] border border-field-line bg-warm-white p-4 text-sm">
    <p className="flex items-center gap-2 font-semibold text-warm-gray-900"><Check size={16} aria-hidden="true" className="text-[#0F6B33] dark:text-[#8FE0B5]" />Invite sent for “{chosen?.title}”</p>
    <p className="mt-1 text-warm-gray-600">{message} If they’re interested, their application reaches you the usual way.</p>
  </div>;
  if (!open.length) {
    const done = listings.find(listing => listing.invited || listing.applied);
    return <p className="text-[15px] text-warm-gray-600">{done ? (done.applied ? `${firstName} already applied to “${done.title}”.` : `You invited ${firstName} to “${done.title}”.`)
      : `Your live listings have used all their invites.`}</p>;
  }
  return <div className="flex flex-col gap-2.5">
    <p className="text-[15px] text-warm-gray-600">Invite {firstName} to apply. They get one email from ugc.community about your listing. We don’t share their email address with you, or yours with them.</p>
    {open.length > 1 && <label className="text-sm font-medium text-warm-gray-900">Listing
      <select value={jobId} onChange={event => setJobId(event.target.value)} className="mt-1 block h-11 w-full rounded-[8px] border border-field-line bg-surface px-3 text-[15px]">
        {open.map(listing => <option key={listing.id} value={listing.id}>{listing.title}</option>)}
      </select></label>}
    {open.length === 1 && <p className="text-sm text-warm-gray-900">For “{open[0].title}”</p>}
    <button type="button" onClick={invite} disabled={state === "sending" || !jobId} className={primary}>{state === "sending" ? "Inviting…" : "Invite to apply"}</button>
    {chosen && <p className="text-xs text-warm-gray-600">{chosen.invitesLeft} of 10 invites left for this listing.</p>}
    {state === "failed" && <p role="alert" className="text-sm text-error">{message}</p>}
  </div>;
}
