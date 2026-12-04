import { redirect, notFound } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { VISIBLE, visibleBindings } from "@/lib/job-board/search";
import type { BoardJob } from "@/lib/job-board/model";
import type { Application } from "@/lib/job-board/applications";
import { ApplicationForm } from "@/components/job-board/application-form";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
import { SourceBadge } from "@/components/job-board/job-table";
import { PAY_LABELS } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { ArrowLeft } from "lucide-react";
export const dynamic = "force-dynamic";
export const metadata = { title: "Apply for a UGC job — ugc.community", robots: { index: false, follow: false } };
export default async function ApplyPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(jobId)) notFound();
  if (!await getServerSession()) redirect(`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`);
  const user = await applicantSession();
  const db = (await boardBindings()).JOB_BOARD;
  const job = await db.prepare(`SELECT * FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(jobId, ...visibleBindings(new Date().toISOString())).first<BoardJob>();
  const existing = await db.prepare("SELECT * FROM board_applications WHERE job_id=? AND user_id=?").bind(jobId, user.id).first<Application>();
  if (!job && !existing) notFound();
  if (job && !job.application_email && !existing) redirect(job.application_url);
  const saved = await getCreatorProfile(db, user.id);
  const pay = job ? compensationSummary(job.compensation_text, job.compensation_type) : "";
  return <div className="relative overflow-hidden min-h-screen"><BackgroundBlobs /><Navbar /><main className="container relative z-[1] max-w-6xl pt-28 sm:pt-32 pb-20">
    <a href="/jobs" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-700 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />Back to opportunities</a>
    <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-12">
      <article className="min-w-0">
        <p className="mb-3 flex flex-wrap items-center gap-2.5 text-sm font-semibold text-warm-gray-800">{job?.company || existing?.company}{job && <SourceBadge kind={job.source_kind} />}</p>
        <h1 className="mb-6 break-words text-[clamp(2.4rem,5.5vw,4rem)] leading-[1] tracking-[-0.02em]">{job?.title || existing?.job_title}</h1>
        {job && <dl className="mb-7 grid grid-cols-2 gap-px overflow-hidden rounded-3xl bg-peach-200 shadow-warm sm:grid-cols-3">{[["Pay", pay, PAY_LABELS[job.compensation_type]], ["Closes", job.closing_at ? job.closing_at.slice(0, 10) : "Not stated", "end of day UTC"], ["Reviewed", job.verified_at?.slice(0, 10) || "Not stated", job.source_kind === "direct" ? "posted directly" : "external source"]].map(([term, value, note]) => <div key={term} className="min-w-0 bg-white px-5 py-4"><dt className="text-xs text-warm-gray-600">{term}</dt><dd className="mt-1 line-clamp-2 break-words font-[family-name:var(--font-display)] text-2xl leading-tight text-warm-gray-900">{value}</dd><dd className="mt-0.5 text-xs text-warm-gray-600">{note}</dd></div>)}</dl>}
        {job?.description && <section className="border-t border-peach-200 py-6"><h2 className="mb-2.5 font-[family-name:var(--font-body)]! text-lg font-semibold!">About the job</h2><p className="whitespace-pre-line break-words leading-relaxed text-warm-gray-700">{job.description}</p></section>}
        {job && [["Deliverables", job.deliverables, "bg-coral-dark"], ["Usage rights", job.usage_rights, "bg-sun"], ["Eligibility", job.eligibility, "bg-rose"], ["Compensation details", job.compensation_text, "bg-apricot"]].map(([title, value, dot]) => <section key={title} className="border-t border-peach-200 py-6"><h2 className="mb-2.5 flex items-center gap-2.5 font-[family-name:var(--font-body)]! text-lg font-semibold!"><span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />{title}</h2><p className="whitespace-pre-line break-words leading-relaxed text-warm-gray-700">{value || "Not stated"}</p></section>)}
      </article>
      <div className="min-w-0 lg:sticky lg:top-28">
    {!job && existing?.status !== "sent" ? <p role="alert" className="rounded-3xl border border-peach-200 bg-white p-6">This job is no longer open for applications. Your previous send status is {existing?.status}. Contact support if you need help confirming it.</p> : !saved && !existing ? <div className="space-y-4 rounded-[28px] border border-peach-200 bg-white p-7 shadow-warm"><h2 className="text-3xl leading-tight">First, create your quick-apply profile</h2><p className="text-warm-gray-700">Save your socials and work samples once. Then return here to add a short note and send your application.</p><a href={`/apply-profile?job=${jobId}`} className="primary-action inline-flex min-h-12 items-center rounded-full px-6 font-semibold">Generate my creator profile</a></div> : <ApplicationForm jobId={jobId} company={existing?.company || job!.company} recipient={existing?.recipient || job!.application_email!} email={existing?.reply_email || user.email} profile={existing ? JSON.parse(existing.profile_json) : saved!.profile} existing={existing ? { status: existing.status, message: existing.message, retryable: Boolean(existing.failure_retryable) } : null} />}
      </div>
    </div>
  </main><Footer /></div>;
}
