"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Keep or restore a reported space, or hide it with a note the creator sees. */
export function SpaceModerationActions({ userId, hidden }: { userId: string; hidden: boolean }) {
  const router = useRouter();
  const [hiding, setHiding] = useState(false), [note, setNote] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function decide(body: { action: "keep" | "restore" } | { action: "hide"; note: string }) {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/spaces/${encodeURIComponent(userId)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save that decision");
      router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save that decision"); }
    finally { setBusy(false); }
  }
  const button = "min-h-11 rounded-full px-5 text-sm font-semibold disabled:opacity-50";
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} onClick={() => decide({ action: hidden ? "restore" : "keep" })} className={`${button} bg-[#1F5A3D] text-white`}>{hidden ? "Restore space" : "Keep: dismiss reports"}</button>
      {!hiding && <button type="button" disabled={busy} onClick={() => setHiding(true)} className={`${button} border-[1.5px] border-[#B0213F] text-[#B0213F]`}>{hidden ? "Keep hidden, update note" : "Hide space"}</button>}
    </div>
    {hiding && <div className="space-y-2">
      <label className="block text-sm font-semibold text-warm-gray-800">Note to the creator (they see this in their editor)
        <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={500} rows={3} placeholder="For example: Your space asks brands to pay you outside ugc.community. Remove that section to have it reviewed again."
          className="mt-1 block w-full rounded-xl border-[1.5px] border-field-line bg-surface px-3 py-2 text-sm font-normal text-warm-gray-900" /></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || note.trim().length < 5} onClick={() => decide({ action: "hide", note })} className={`${button} bg-[#B0213F] text-white`}>Hide with this note</button>
        <button type="button" onClick={() => setHiding(false)} className={`${button} border-[1.5px] border-field-line text-warm-gray-800`}>Cancel</button>
      </div>
    </div>}
    {error && <p role="alert" className="text-sm font-medium text-[#B0213F]">{error}</p>}
  </div>;
}
