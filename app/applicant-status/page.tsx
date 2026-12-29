import type { Metadata } from "next";
import { EmailPage, card, primary, secondary, DoneIcon } from "@/components/email/email-page";
import { boardBindings } from "@/lib/job-board/access";
import { APPLICANT_STATUS_LABELS, EMAIL_STATUSES, EMAIL_STATUS_ACTIONS, isEmailStatus } from "@/lib/job-board/applicant-inbox-terms";
import { applicantForToken } from "@/lib/job-board/applicant-status-links";

export const dynamic = "force-dynamic";
// same-origin, not no-referrer: the form's POST needs its Origin header, and other sites still never see the token.
export const metadata: Metadata = { title: "Sort an applicant — ugc.community", robots: { index: false, follow: false }, referrer: "same-origin" };

/**
 * Where the application email's buttons land. Nothing is saved until a button here is pressed: mail scanners open links.
 * It never says how the applicant is labelled now, because a brand's reply can pass these links on to the creator.
 */
export default async function ApplicantStatusPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token, status, done, error } = await searchParams;
  let applicant: Awaited<ReturnType<typeof applicantForToken>> = null, failed = false;
  if (typeof token === "string") {
    try { applicant = await applicantForToken((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", token); } catch { failed = true; }
  }
  if (!applicant) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">{failed ? "Something went wrong" : "This link doesn’t work"}</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">{failed ? "Open the link again in a moment." : "It may be incomplete. Open the application email again and use its buttons, or sort applicants from your listings."}</p>
    <a href="/dashboard/postings" className={secondary}>Your listings</a>
  </section></EmailPage>;

  const saved = isEmailStatus(done) ? done : null, asked = !saved && isEmailStatus(status) ? status : null;
  const heading = saved ? `${applicant.name}: ${APPLICANT_STATUS_LABELS[saved]}` : asked ? `Mark ${applicant.name} as ${APPLICANT_STATUS_LABELS[asked].toLowerCase()}?` : `Sort ${applicant.name}’s application`;
  return <EmailPage><section className={card}>
    {saved && <DoneIcon />}
    <h1 role={saved ? "status" : undefined} data-testid="applicant-status-heading" className="mb-1 text-[28px] leading-[1.15] tracking-[-0.03em] [overflow-wrap:anywhere]">{heading}</h1>
    <p className="mb-6 text-sm text-warm-gray-600 [overflow-wrap:anywhere]">{applicant.jobTitle} at {applicant.company}</p>
    {error && !saved && <p role="alert" className="mb-6 text-[15px] text-warm-gray-900">That didn’t save. Try again in a moment.</p>}
    <p className="mb-4 text-[15px] text-warm-gray-700">{saved ? "Saved. We don’t tell the creator your answer, so reply to their application email to get in touch. Changed your mind?" : "Only your team sees your answer. The creator just sees that you’ve opened their application."}</p>
    <div className="flex flex-wrap gap-2">{EMAIL_STATUSES.filter(key => key !== saved).map(key => <form key={key} method="post" action="/api/job-board/applicant-status">
      <input type="hidden" name="token" value={token as string} /><input type="hidden" name="status" value={key} />
      <button data-testid={`applicant-status-${key}`} className={key === asked ? primary : secondary}>{EMAIL_STATUS_ACTIONS[key]}</button>
    </form>)}</div>
    <p className="mt-8 text-sm"><a href={`/dashboard/postings/${encodeURIComponent(applicant.jobId)}/applicants`} className="underline underline-offset-4">See all applicants</a></p>
  </section></EmailPage>;
}
