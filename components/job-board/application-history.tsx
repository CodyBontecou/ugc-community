import Link from "next/link";
import { BriefcaseBusiness } from "lucide-react";
import { applicationStatusLabel, type ApplicationHistoryEntry } from "@/lib/job-board/application-history";
import { compensationSummary } from "@/lib/job-board/presentation";
import { shortDate } from "./apply-panels";
import { ConfirmHire } from "@/components/community/confirm-hire";
import type { CreatorCollab } from "@/lib/job-board/collabs";

function statusTone(application: Pick<ApplicationHistoryEntry, "status" | "failure_retryable">) {
  if (application.status === "sent") return "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]";
  if (application.status === "failed" && application.failure_retryable) return "bg-[#FFF5F5] text-[#A51D26] dark:bg-[#2A1517] dark:text-[#FF8A8F]";
  return "bg-[#FFF4E0] text-[#8A4B00] dark:bg-[#2E2410] dark:text-[#FCD34D]";
}

const card = "rounded-[12px] border border-field-line bg-surface";

export function ApplicationHistory({ applications, collabs }: { applications: ApplicationHistoryEntry[] | null; /** Verified-work requests by application id; undefined hides the control. */ collabs?: Record<string, CreatorCollab> }) {
  const openRequests = collabs ? Object.values(collabs).filter(collab => collab.status === "requested").length : 0;
  if (applications === null) return (
    <section id="applications" role="alert" aria-labelledby="applications-heading" className={`${card} scroll-mt-24 border-[#F5C2C4] p-7 dark:border-[#5A2A2D]`}>
      <h2 id="applications-heading" className="mb-1.5 text-[19px]">Your applications</h2>
      <p className="mb-4 text-sm text-warm-gray-600">Application history is temporarily unavailable. Please try again shortly. Nothing you sent is lost.</p>
      <a href="/dashboard" className="inline-flex h-10 items-center rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Try again</a>
    </section>
  );
  if (applications.length === 0) return (
    <section id="applications" aria-labelledby="applications-heading" className={`${card} scroll-mt-24 p-7 text-center`}>
      <BriefcaseBusiness size={28} aria-hidden="true" className="mx-auto mb-3 text-warm-gray-500" />
      <h2 id="applications-heading" className="mb-1.5 text-[19px]">Find your next opportunity</h2>
      <p className="mx-auto mb-4 max-w-[320px] text-sm text-warm-gray-600">You haven’t submitted an email application yet. Browse the job board and apply when you find a brief that fits.</p>
      <Link href="/jobs" className="inline-flex h-10 items-center rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Browse jobs</Link>
    </section>
  );
  return (
    <section id="applications" aria-labelledby="applications-heading" className={`${card} scroll-mt-24 overflow-hidden`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-field-line px-[22px] py-2">
        <h2 id="applications-heading" className="text-[17px]">Your applications <span className="font-mono font-normal text-warm-gray-500">{applications.length}</span></h2>
        <Link href="/jobs" className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900 underline-offset-4 hover:underline">Find more jobs</Link>
      </div>
      <ul>{applications.map(application => {
        const pay = application.compensation_type ? compensationSummary(application.compensation_text || "", application.compensation_type) : null;
        return <li key={application.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-field-line px-[22px] py-3.5 last:border-b-0 dark:border-field-line [overflow-wrap:anywhere]">
          <span className="min-w-0 flex-[1_1_260px]">
            <Link href={`/jobs/${application.job_id}/apply`} className="text-[15px] font-medium text-warm-gray-900 hover:underline">{application.job_title}</Link>
            <span className="block text-[13px] text-warm-gray-500">{application.company}{pay && <> · <span className="font-mono">{pay}</span></>}</span>
          </span>
          <span className="flex items-center gap-3">
            <time dateTime={application.created_at} className="font-mono text-[13px] text-warm-gray-600">{shortDate(application.created_at)}</time>
            {application.status === "sent" && application.seen_at
              ? <span data-testid={`application-seen-${application.id}`} className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-ink px-2 text-xs font-medium text-on-ink">Seen {shortDate(application.seen_at)}</span>
              : <span className={`inline-flex h-6 items-center whitespace-nowrap rounded-full px-2 text-xs font-medium ${statusTone(application)}`}>{applicationStatusLabel(application)}</span>}
          </span>
          {collabs && application.status === "sent" && <ConfirmHire applicationId={application.id} company={application.company} jobTitle={application.job_title} initial={collabs[application.id] ?? null} openRequests={openRequests} />}
        </li>;
      })}</ul>
      <p className="border-t border-field-line bg-warm-white px-[22px] py-3 text-[13px] text-warm-gray-600">Applications sent by email through ugc.community appear here. “Seen” means the brand opened it here; many read it by email instead, which we can’t see. Ones made on a brand’s own site are tracked by the brand.{applications.length === 50 ? " Showing your 50 most recent." : ""}</p>
    </section>
  );
}
