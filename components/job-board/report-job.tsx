import { Flag } from "lucide-react";
import { JOB_REPORT_REASONS } from "@/lib/job-board/job-report-reasons";

/**
 * A quiet "Report this listing" link under a job that opens a short form in place. Plain markup, so the public
 * Worker can render it too: lib/job-board/report-job-enhance.ts sends it (public pages load it from browser.ts,
 * Next pages from ShowcaseScript).
 */
export function ReportJob({ jobId }: { jobId: string }) {
  return <div data-report-job={jobId}>
    <details className="group">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-warm-gray-600 underline-offset-4 hover:text-warm-gray-900 hover:underline group-open:hidden [&::-webkit-details-marker]:hidden">
        <Flag size={14} aria-hidden="true" />Report this listing</summary>
      <form data-report-form="" className="space-y-3 rounded-[12px] border border-field-line bg-surface p-4">
        <fieldset className="space-y-1">
          <legend className="mb-1 font-semibold text-warm-gray-900">What’s wrong with this listing?</legend>
          {Object.entries(JOB_REPORT_REASONS).map(([value, label]) => <label key={value} className="flex min-h-10 items-center gap-3 text-sm text-warm-gray-800">
            <input type="radio" name="reason" value={value} className="size-4 accent-[#E0457B]" />{label}</label>)}
        </fieldset>
        <label className="block text-sm font-semibold text-warm-gray-800">Details (optional)
          <textarea name="details" maxLength={500} rows={3} className="mt-1 block w-full rounded-[6px] border border-field-line bg-surface px-3 py-2 text-sm font-normal text-warm-gray-900" /></label>
        <p className="text-xs text-warm-gray-600">The report goes to ugc.community admins, not to the brand. Never pay a brand to apply for a job.</p>
        <p role="alert" data-report-error="" hidden className="text-sm font-medium text-[#B0213F] dark:text-[#FF9DB0]" />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="h-10 rounded-[6px] bg-ink px-4 text-sm font-medium text-on-ink hover:bg-ink-hover disabled:opacity-50">Send report</button>
          <button type="button" data-report-cancel="" className="h-10 rounded-[6px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Cancel</button>
        </div>
      </form>
    </details>
    <p role="status" data-report-sent="" hidden className="text-sm text-warm-gray-600">Thanks. An admin will review this listing.</p>
  </div>;
}
