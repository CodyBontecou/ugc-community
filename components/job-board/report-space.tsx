"use client";
import { useState, type FormEvent } from "react";
import { Flag } from "lucide-react";
import { REPORT_REASONS, type ReportReason, type ReportTarget } from "@/lib/job-board/space-report-reasons";

/** A quiet "Report this space" link under a creator's space that opens a short form in place. */
export function ReportSpace({ target, name }: { target: ReportTarget; name: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle"), [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) { setError("Choose a reason"); return; }
    setState("sending"); setError("");
    try {
      const response = await fetch("/api/job-board/space-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...target, reason, details }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not send your report");
      setState("sent");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not send your report"); setState("idle"); }
  }

  if (state === "sent") return <p role="status" className="text-sm text-warm-gray-600">Thanks. An admin will review {name}’s space.</p>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 underline-offset-4 hover:text-warm-gray-900 hover:underline">
    <Flag size={14} aria-hidden="true" />Report this space</button>;
  return <form onSubmit={send} className="space-y-3 rounded-2xl border border-peach-200 bg-surface p-4">
    <fieldset className="space-y-1">
      <legend className="mb-1 font-semibold text-warm-gray-900">What’s wrong with {name}’s space?</legend>
      {(Object.entries(REPORT_REASONS) as [ReportReason, string][]).map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-3 text-sm text-warm-gray-800">
        <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="size-4 accent-coral-dark" />{label}</label>)}
    </fieldset>
    <label className="block text-sm font-semibold text-warm-gray-800">Details (optional)
      <textarea value={details} onChange={e => setDetails(e.target.value)} maxLength={500} rows={3} className="mt-1 block w-full rounded-xl border-[1.5px] border-field-line bg-surface px-3 py-2 text-sm font-normal text-warm-gray-900" /></label>
    <p className="text-xs text-warm-gray-600">The report goes to ugc.community admins, not to the creator.</p>
    {error && <p role="alert" className="text-sm font-medium text-[#B0213F]">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={state === "sending"} className="min-h-11 rounded-full bg-[#1A1614] px-5 text-sm font-semibold text-white disabled:opacity-50">{state === "sending" ? "Sending…" : "Send report"}</button>
      <button type="button" onClick={() => { setOpen(false); setError(""); }} className="min-h-11 rounded-full border-[1.5px] border-field-line px-5 text-sm font-semibold text-warm-gray-800">Cancel</button>
    </div>
  </form>;
}
