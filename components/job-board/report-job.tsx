"use client";
import { useState, type FormEvent } from "react";
import { Flag } from "lucide-react";
import { JOB_REPORT_REASONS, type JobReportReason } from "@/lib/job-board/job-report-reasons";

/** A quiet "Report this listing" link under a job that opens a short form in place. */
export function ReportJob({ jobId }: { jobId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<JobReportReason | "">("");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle"), [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) { setError("Choose a reason"); return; }
    setState("sending"); setError("");
    try {
      const response = await fetch("/api/job-board/job-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId, reason, details }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not send your report");
      setState("sent");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not send your report"); setState("idle"); }
  }

  if (state === "sent") return <p role="status" className="text-sm text-warm-gray-600">Thanks. An admin will review this listing.</p>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 underline-offset-4 hover:text-warm-gray-900 hover:underline">
    <Flag size={14} aria-hidden="true" />Report this listing</button>;
  return <form onSubmit={send} className="space-y-3 rounded-[12px] border border-field-line bg-surface p-4">
    <fieldset className="space-y-1">
      <legend className="mb-1 font-semibold text-warm-gray-900">What’s wrong with this listing?</legend>
      {(Object.entries(JOB_REPORT_REASONS) as [JobReportReason, string][]).map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-3 text-sm text-warm-gray-800">
        <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="size-4 accent-[#E0457B]" />{label}</label>)}
    </fieldset>
    <label className="block text-sm font-semibold text-warm-gray-800">Details (optional)
      <textarea value={details} onChange={e => setDetails(e.target.value)} maxLength={500} rows={3} className="mt-1 block w-full rounded-[6px] border border-field-line bg-surface px-3 py-2 text-sm font-normal text-warm-gray-900" /></label>
    <p className="text-xs text-warm-gray-600">The report goes to ugc.community admins, not to the brand. Never pay a brand to apply for a job.</p>
    {error && <p role="alert" className="text-sm font-medium text-[#B0213F] dark:text-[#FF9DB0]">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={state === "sending"} className="h-10 rounded-[6px] bg-ink px-4 text-sm font-medium text-on-ink hover:bg-ink-hover disabled:opacity-50">{state === "sending" ? "Sending…" : "Send report"}</button>
      <button type="button" onClick={() => { setOpen(false); setError(""); }} className="h-10 rounded-[6px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Cancel</button>
    </div>
  </form>;
}
