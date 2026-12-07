import { notFound } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { VISIBLE, visibleBindings } from "@/lib/job-board/search";
import type { BoardJob } from "@/lib/job-board/model";
import type { Application } from "@/lib/job-board/applications";
import { applyState, DAILY_APPLICATION_LIMIT, type ApplyState } from "@/lib/job-board/apply-state";
import { ApplicationForm } from "@/components/job-board/application-form";
import { ApplyNotice, ApplyOutcome, ExternalArrow, applyCard, primaryButton, secondaryButton, shortDate } from "@/components/job-board/apply-panels";
import { Navbar, Footer } from "@/components/landing";
import { compensationSummary } from "@/lib/job-board/presentation";
import { APPLY_LINK_REL, applyLink, goPath } from "@/lib/job-board/display";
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
    return <ApplyLayout back={back} job={job}><Heading job={job!} /><ApplyNotice title="Sign in to apply" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} className={primaryButton}>Sign in with email</a>}>We’ll email you a sign-in link. You’ll come straight back to this job.</ApplyNotice></ApplyLayout>;
  }
  const user = await applicantSession();
  const [existing, saved, today] = await Promise.all([
    db.prepare("SELECT * FROM board_applications WHERE job_id=? AND user_id=?").bind(jobId, user.id).first<Application>(),
    getCreatorProfile(db, user.id),
    db.prepare("SELECT COUNT(*) AS n FROM board_applications WHERE user_id=? AND created_at>=?").bind(user.id, new Date(Date.now() - 86400_000).toISOString()).first<{ n: number }>(),
  ]);
  const state = applyState({ job, open, existing, emailVerified: user.emailVerified, hasProfile: Boolean(saved), sentToday: today?.n ?? 0, now });
  if (!state) notFound();
  const company = existing?.company || job!.company, title = existing?.job_title || job!.title;
  const panel = state.kind === "form" || state.kind === "retry"
    ? <ApplicationForm jobId={jobId} company={company} jobTitle={title} email={existing?.reply_email || user.email} profile={existing ? JSON.parse(existing.profile_json) : saved!.profile} savedMessage={existing?.message} retry={state.kind === "retry"} />
    : <><Heading job={{ company, title }} /><Notice state={state} jobId={jobId} company={company} email={existing?.reply_email || user.email} /></>;
  return <ApplyLayout back={back} job={open ? job : null}>{panel}</ApplyLayout>;
}

function ApplyLayout({ back, job, children }: { back: string; job: BoardJob | null; children: ReactNode }) {
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 sunset-fill md:mt-16" /><main className="mx-auto max-w-[1200px] px-4 pb-20 pt-6 sm:px-6">
    <a href={back} className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm text-warm-gray-600 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />{back === "/jobs" ? "Browse open jobs" : "Back to the job"}</a>
    <div className="flex flex-wrap items-start gap-6">
      <div className={`min-w-0 flex-[999_1_560px] ${job ? "" : "max-w-2xl"}`}>{children}</div>
      {job && <JobSummary job={job} />}
    </div>
  </main><Footer /></div>;
}

function Heading({ job }: { job: { company: string; title: string } }) {
  return <div className="mb-6"><p className="text-sm text-warm-gray-600">{job.company}</p><h1 className="mt-0.5 break-words font-[family-name:var(--font-body)] text-[28px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[32px]">{job.title}</h1></div>;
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

function Notice({ state, jobId, company, email }: { state: Exclude<ApplyState, { kind: "form" | "retry" }>; jobId: string; company: string; email: string }) {
  switch (state.kind) {
    case "sent": return <ApplyOutcome kind="sent" company={company} email={email} sentAt={state.sentAt} />;
    case "uncertain": return <ApplyOutcome kind="uncertain" company={company} email={email} />;
    case "no-profile": return <ApplyNotice tone="invite" title="Set up your profile once, then apply in one click" actions={<a href={`/apply-profile?job=${jobId}`} className={primaryButton}>Set up profile</a>}>Brands get your details and work links with every application. It takes about two minutes.</ApplyNotice>;
    case "closed": return <ApplyNotice title={state.closedAt ? <>This job closed on <span className="tabular-nums">{shortDate(state.closedAt)}</span></> : "This job is no longer open"} actions={<a href="/jobs" className={primaryButton}>Browse open jobs</a>}>It’s no longer taking applications. Similar briefs are open now.</ApplyNotice>;
    case "external": return <ApplyNotice title={`Apply on ${company}’s website`} actions={<a href={applyLink(state.url, jobId) ? goPath(jobId) : undefined} target="_blank" rel={APPLY_LINK_REL} className={primaryButton}>Continue to their site<ExternalArrow /></a>}>This brand takes applications on its own site, so quick apply isn’t available and it won’t show in your history.</ApplyNotice>;
    // Sign-in links verify the address they were sent to.
    case "unverified": return <ApplyNotice title="Verify your email before applying" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} className={secondaryButton}>Send a sign-in link</a>}>Brands reply by email, so we need to know yours works. Sign in with a link sent to <span className="[overflow-wrap:anywhere] tabular-nums">{email}</span>.</ApplyNotice>;
    case "limit": return <ApplyNotice title={`You’ve sent ${DAILY_APPLICATION_LIMIT} applications today`} actions={<a href="/dashboard#applications" className={secondaryButton}>View today’s applications</a>}>That’s the daily limit, which keeps applications thoughtful. You can apply to this job tomorrow if it’s still open.</ApplyNotice>;
    case "sending": return <ApplyNotice role="status" title="Your application is being sent" actions={<a href={`/jobs/${jobId}/apply`} className={secondaryButton}>Check again</a>}>Check again in a moment. We won’t send it twice.</ApplyNotice>;
  }
}
