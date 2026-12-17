import { notFound } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { VISIBLE, visibleBindings } from "@/lib/job-board/search";
import type { BoardJob } from "@/lib/job-board/model";
import { ApplyHeading, ApplyPanel } from "@/components/job-board/apply-panel";
import { ApplyNotice, applyCard, primaryButton, shortDate } from "@/components/job-board/apply-panels";
import { ApplicationForm } from "@/components/job-board/application-form";
import { starterProfile } from "@/lib/job-board/profiles";
import { FormPage } from "@/components/showcase/page-shell";
import { compensationSummary } from "@/lib/job-board/presentation";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
export const dynamic = "force-dynamic";
export const metadata = { title: "Apply for a UGC job — ugc.community", robots: { index: false, follow: false } };

export default async function ApplyPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(jobId)) notFound();
  const now = new Date().toISOString();
  const db = (await boardBindings()).JOB_BOARD;
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(jobId).first<BoardJob>();
  const open = job ? Boolean(await db.prepare(`SELECT 1 FROM board_jobs WHERE id=? AND ${VISIBLE}`).bind(jobId, ...visibleBindings(now)).first()) : false;
  const back = open ? `/jobs/${jobId}` : "/jobs";

  if (!await getServerSession()) {
    if (!open) notFound();
    // Write first, confirm last: a quick-apply listing takes the application now and emails one link that confirms
    // the address, signs in and sends it (lib/job-board/application-drafts.ts).
    if (job!.application_email) return <ApplyLayout back={back} job={job}><ApplicationForm jobId={jobId} company={job!.company} jobTitle={job!.title} email="" profile={starterProfile({ name: "", link: "", niches: "" })} guest unlisted />
      <p className="mt-4 px-1 text-sm text-warm-gray-600">Have an account? <a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} className="text-rose-deep underline underline-offset-4">Sign in</a> to apply with your saved profile.</p></ApplyLayout>;
    return <ApplyLayout back={back} job={job}><ApplyHeading job={job!} /><ApplyNotice title="Sign in to apply" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} className={primaryButton}>Sign in with email</a>}>We’ll email you a sign-in link. You’ll come straight back to this job.</ApplyNotice></ApplyLayout>;
  }
  const panel = await ApplyPanel({ db, job, open, jobId, now });
  if (!panel) notFound();
  return <ApplyLayout back={back} job={open ? job : null}>{panel}</ApplyLayout>;
}

function ApplyLayout({ back, job, children }: { back: string; job: BoardJob | null; children: ReactNode }) {
  return <FormPage wide><main className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6">
    <a href={back} className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />{back === "/jobs" ? "Browse open jobs" : "Back to the job"}</a>
    <div className="flex flex-wrap items-start gap-6">
      <div className={`min-w-0 flex-[999_1_560px] ${job ? "" : "max-w-2xl"}`}>{children}</div>
      {job && <JobSummary job={job} />}
    </div>
  </main></FormPage>;
}

function JobSummary({ job }: { job: BoardJob }) {
  const rows = [["Pay", compensationSummary(job.compensation_text, job.compensation_type), true], ["Deliverables", job.deliverables, false], ["Closes", job.closing_at ? shortDate(job.closing_at) : "", true]].filter(([, value]) => value) as [string, string, boolean][];
  return <aside className="flex max-w-[340px] flex-[1_1_280px] flex-col gap-3 max-sm:max-w-none">
    <div className={`${applyCard} px-5 py-[18px] [overflow-wrap:anywhere]`}>
      <p className="mb-0.5 text-[15px] font-semibold">{job.title}</p>
      <p className="mb-3 text-[13px] text-warm-gray-600">{job.company}</p>
      <dl className="flex flex-col gap-2.5">{rows.map(([term, value, numeric]) => <div key={term}><dt className="text-xs text-warm-gray-600">{term}</dt><dd className={`mt-0.5 line-clamp-3 text-sm ${numeric ? "tabular-nums" : ""}`}>{value}</dd></div>)}</dl>
    </div>
    <p className="px-1 text-[13px] text-warm-gray-600">The brand replies to you directly by email. We don’t share your email until you send.</p>
  </aside>;
}

