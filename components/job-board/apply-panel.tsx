import "server-only";
import type { D1Database } from "@/cloudflare-env";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { getCreatorProfile, starterProfile } from "@/lib/job-board/profiles";
import { authDb } from "@/lib/auth/db";
import { users } from "@/lib/auth/schema";
import { eq } from "drizzle-orm";
import type { BoardJob } from "@/lib/job-board/model";
import type { Application } from "@/lib/job-board/applications";
import { applyState, DAILY_APPLICATION_LIMIT, type ApplyState } from "@/lib/job-board/apply-state";
import { ApplicationForm } from "./application-form";
import { ApplyNotice, ApplyOutcome, ExternalArrow, primaryButton, secondaryButton, shortDate } from "./apply-panels";
import { APPLY_LINK_REL, applyLink, goPath } from "@/lib/job-board/display";

/**
 * Quick apply for a signed-in creator: the form, or the one notice that explains what's in the way. Shared by the
 * apply page and the Apply pop-up on a job page (v3 "Job"). Null when the job doesn't exist for this account.
 */
export async function ApplyPanel({ db, job, open, jobId, now }: { db: D1Database; job: BoardJob | null; open: boolean; jobId: string; now: string }) {
  const user = await applicantSession();
  const [existing, saved, today] = await Promise.all([
    db.prepare("SELECT * FROM board_applications WHERE job_id=? AND user_id=?").bind(jobId, user.id).first<Application>(),
    getCreatorProfile(db, user.id),
    db.prepare("SELECT COUNT(*) AS n FROM board_applications WHERE user_id=? AND created_at>=?").bind(user.id, new Date(Date.now() - 86400_000).toISOString()).first<{ n: number }>(),
  ]);
  const state = applyState({ job, open, existing, emailVerified: user.emailVerified, hasProfile: Boolean(saved), sentToday: today?.n ?? 0, now });
  if (!state) return null;
  const company = existing?.company || job!.company, title = existing?.job_title || job!.title;
  // No profile yet: the form asks for the few details a profile needs and saves it with the application, instead of
  // sending them to /apply-profile first (most first-time applicants left at that detour).
  if (state.kind === "no-profile") {
    const account = await authDb.query.users.findFirst({ where: eq(users.id, user.id), columns: { name: true, displayName: true, websiteUrl: true } });
    const profile = starterProfile({ name: account?.displayName || account?.name || "", link: account?.websiteUrl || "", niches: "" });
    return <ApplicationForm jobId={jobId} company={company} jobTitle={title} email={user.email} profile={profile} starter unlisted />;
  }
  return state.kind === "form" || state.kind === "retry"
    ? <ApplicationForm jobId={jobId} company={company} jobTitle={title} email={existing?.reply_email || user.email} profile={existing ? JSON.parse(existing.profile_json) : saved!.profile} savedMessage={existing?.message} retry={state.kind === "retry"} unlisted={saved ? !saved.searchable : false} />
    : <><ApplyHeading job={{ company, title }} /><Notice state={state} jobId={jobId} company={company} email={existing?.reply_email || user.email} unlisted={saved ? !saved.searchable : false} /></>;
}

export function ApplyHeading({ job }: { job: { company: string; title: string } }) {
  return <div className="mb-6"><p className="text-sm text-warm-gray-600">{job.company}</p><h1 className="mt-0.5 break-words font-[family-name:var(--font-body)] text-[28px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[32px]">{job.title}</h1></div>;
}

function Notice({ state, jobId, company, email, unlisted }: { state: Exclude<ApplyState, { kind: "form" | "retry" | "no-profile" }>; jobId: string; company: string; email: string; unlisted: boolean }) {
  switch (state.kind) {
    case "sent": return <ApplyOutcome kind="sent" company={company} email={email} sentAt={state.sentAt} unlisted={unlisted} />;
    case "uncertain": return <ApplyOutcome kind="uncertain" company={company} email={email} />;
    case "closed": return <ApplyNotice title={state.closedAt ? <>This job closed on <span className="tabular-nums">{shortDate(state.closedAt)}</span></> : "This job is no longer open"} actions={<a href="/jobs" className={primaryButton}>Browse open jobs</a>}>It’s no longer taking applications. Similar briefs are open now.</ApplyNotice>;
    case "external": return <ApplyNotice title={`Apply on ${company}’s website`} actions={<a href={applyLink(state.url, jobId) ? goPath(jobId) : undefined} target="_blank" rel={APPLY_LINK_REL} className={primaryButton}>Continue to their site<ExternalArrow /></a>}>This brand takes applications on its own site, so quick apply isn’t available and it won’t show in your history.</ApplyNotice>;
    // Sign-in links verify the address they were sent to.
    case "unverified": return <ApplyNotice title="Verify your email before applying" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} className={secondaryButton}>Send a sign-in link</a>}>Brands reply by email, so we need to know yours works. Sign in with a link sent to <span className="[overflow-wrap:anywhere] tabular-nums">{email}</span>.</ApplyNotice>;
    case "limit": return <ApplyNotice title={`You’ve sent ${DAILY_APPLICATION_LIMIT} applications today`} actions={<a href="/dashboard#applications" className={secondaryButton}>View today’s applications</a>}>That’s the daily limit, which keeps applications thoughtful. You can apply to this job tomorrow if it’s still open.</ApplyNotice>;
    case "sending": return <ApplyNotice role="status" title="Your application is being sent" actions={<a href={`/jobs/${jobId}/apply`} className={secondaryButton}>Check again</a>}>Check again in a moment. We won’t send it twice.</ApplyNotice>;
  }
}
