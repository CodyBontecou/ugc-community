"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { APPLICANT_STATUSES, APPLICANT_STATUS_LABELS, type ApplicantStatus } from "@/lib/job-board/applicant-inbox-terms";

/** The poster's label on one application. Saves on change; the list re-renders so the filter counts follow. */
export function ApplicantStatusControl({ applicationId, status }: { applicationId: string; status: ApplicantStatus }) {
  const router = useRouter();
  const [value, setValue] = useState(status), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function change(next: ApplicantStatus) {
    const before = value;
    setValue(next); setBusy(true); setError("");
    try {
      const response = await fetch(`/api/job-board/applicants/${encodeURIComponent(applicationId)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: next }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "Couldn’t save. Please try again.");
      router.refresh();
    } catch (error) { setValue(before); setError(error instanceof Error ? error.message : "Couldn’t save. Please try again."); }
    finally { setBusy(false); }
  }
  return <div className="flex flex-col items-end gap-1">
    <label className="flex items-center gap-2 text-[13px] text-warm-gray-600">Status
      <select value={value} disabled={busy} onChange={event => change(event.target.value as ApplicantStatus)} data-testid={`applicant-status-${applicationId}`}
        className="h-9 rounded-[6px] border border-field-line bg-surface px-2.5 text-[13px] font-medium text-warm-gray-900 disabled:opacity-60">
        {APPLICANT_STATUSES.map(key => <option key={key} value={key}>{APPLICANT_STATUS_LABELS[key]}</option>)}
      </select>
    </label>
    {error && <p role="alert" className="text-[13px] text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
  </div>;
}
