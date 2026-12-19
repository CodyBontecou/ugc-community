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
  return <div className="flex w-full flex-col gap-1 sm:w-auto">
    <div role="group" aria-label={`Status for ${name}`} className="grid w-full grid-cols-2 gap-0.5 rounded-[8px] border border-field-line bg-surface p-0.5 sm:inline-flex sm:w-auto">
      {APPLICANT_STATUSES.map(key => <button key={key} type="button" aria-pressed={value === key} disabled={busy} onClick={() => value !== key && change(key)}
        data-testid={`applicant-${applicationId}-status-${key}`}
        data-status={key}
        className="inline-flex h-8 items-center justify-center rounded-[6px] px-2.5 sm:h-7 text-[13px] text-warm-gray-600 hover:bg-field-line/50 hover:text-ink disabled:cursor-progress aria-pressed:bg-field-line aria-pressed:font-semibold aria-pressed:text-ink data-[status=hired]:aria-pressed:bg-success-soft data-[status=hired]:aria-pressed:text-success">
        {APPLICANT_STATUS_LABELS[key]}</button>)}
    </div>
    {error && <p role="alert" className="text-[13px] text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
  </div>;
}
