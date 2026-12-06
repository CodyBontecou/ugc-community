"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Approve or reject an uploaded video waiting for approval. Both email the creator; the note goes with the email. */
export function UploadApprovalActions({ id }: { id: string }) {
  const router = useRouter();
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function decide(action: "approve" | "reject") {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/community/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, note }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save that decision");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save that decision"); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <label className="block text-xs font-medium text-warm-gray-700">Note to the creator (optional, sent with the email)
      <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={2} className="mt-1 block w-full rounded-[8px] border border-field-line bg-surface px-2.5 py-1.5 text-sm font-normal" /></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => decide("approve")} className="min-h-10 rounded-[8px] bg-ink px-3.5 text-sm font-semibold text-on-ink disabled:opacity-50">Approve</button>
      <button type="button" disabled={busy} onClick={() => decide("reject")} className="min-h-10 rounded-[8px] border border-[#B0213F] px-3.5 text-sm font-semibold text-[#B0213F] disabled:opacity-50 dark:border-[#FF8A8F] dark:text-[#FF8A8F]">Reject</button>
    </div>
    {error && <p role="alert" className="text-sm font-medium text-[#B0213F] dark:text-[#FF8A8F]">{error}</p>}
  </div>;
}
