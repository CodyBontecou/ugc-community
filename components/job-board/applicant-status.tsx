"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { APPLICANT_STATUSES, APPLICANT_STATUS_LABELS, type ApplicantStatus } from "@/lib/job-board/applicant-inbox-terms";

/** The poster's label on one application: one tap saves it; the list re-renders so the filter counts follow. */
export function ApplicantStatusControl({ applicationId, name, status }: { applicationId: string; name: string; status: ApplicantStatus }) {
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
  return <div className="flex flex-col gap-1">
    <div role="group" aria-label={`Status for ${name}`} className="flex flex-wrap gap-1">
      {APPLICANT_STATUSES.map(key => <button key={key} type="button" aria-pressed={value === key} disabled={busy} onClick={() => value !== key && change(key)}
        data-testid={`applicant-${applicationId}-status-${key}`}
        className="inline-flex h-8 items-center rounded-[6px] border border-field-line bg-surface px-2.5 text-[13px] font-medium text-warm-gray-700 hover:bg-peach-100 disabled:cursor-progress aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white dark:aria-pressed:bg-[#EDEDED] dark:aria-pressed:text-[#0A0A0A]">
        {APPLICANT_STATUS_LABELS[key]}</button>)}
    </div>
    {error && <p role="alert" className="text-[13px] text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
  </div>;
}
