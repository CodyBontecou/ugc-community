import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { draftByToken } from "@/lib/job-board/application-drafts";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import { ApplyHeading, ApplyNotice, applyCard, primaryButton, secondaryButton } from "@/components/job-board/apply-panels";
import { ApplyLayout } from "@/components/job-board/apply-layout";
import type { BoardJob } from "@/lib/job-board/model";
export const dynamic = "force-dynamic";
// The token is in this page’s URL: keep it out of search and of referrers to other sites. Not "no-referrer": with it
// Chrome sends `Origin: null` on the form post, which sameOrigin refuses.
export const metadata = { title: "Confirm your application — ugc.community", robots: { index: false, follow: false }, referrer: "same-origin" as const };

/**
 * The confirm email's link lands here. Opening it changes nothing (mail scanners open links); the button posts the
 * token, which signs the creator in and sends the application (lib/job-board/application-drafts.ts).
 */
export default async function ConfirmApplicationPage({ params, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ token?: string }> }) {
  const { jobId } = await params;
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(jobId)) notFound();
  const token = String((await searchParams).token ?? "");
  const db = (await boardBindings()).JOB_BOARD;
  const lookup = await draftByToken(db, token);
  const apply = `/jobs/${jobId}/apply`;
  // The same frame as the apply page (back link, job summary), so the email's link doesn't land on a different layout.
  const row = lookup.kind !== "missing" && lookup.job.open ? await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(jobId).first<BoardJob>() : null;
  const Layout = ({ children }: { children: React.ReactNode }) => <ApplyLayout back={row ? `/jobs/${jobId}` : "/jobs"} job={row}>{children}</ApplyLayout>;
  if (lookup.kind === "missing" || lookup.draft.job_id !== jobId) return <Layout><ApplyNotice title="This link has expired or was replaced" actions={<a href={apply} className={primaryButton}>Write your application again</a>}>Confirm links work for 7 days, and only the newest one for each job. Nothing was sent to the brand.</ApplyNotice></Layout>;
  const { draft, job } = lookup;
  if (lookup.kind === "sent") return <Layout><ApplyHeading job={job} /><ApplyNotice title="Your application was sent" actions={<a href={apply} className={secondaryButton}>See it</a>}>{job.company} will reply to {draft.email} if they want to work with you.</ApplyNotice></Layout>;
  if (lookup.kind === "used") return <Layout><ApplyHeading job={job} /><ApplyNotice title="This link was already used" actions={<a href={apply} className={primaryButton}>Check your application</a>}>Each confirm link works once. Sign in as {draft.email} to see whether it went out.</ApplyNotice></Layout>;
  if (!job.open) return <Layout><ApplyHeading job={job} /><ApplyNotice title="This job closed before you confirmed" actions={<a href="/jobs" className={primaryButton}>Browse open jobs</a>}>It’s no longer taking applications, so nothing was sent. Similar briefs are open now.</ApplyNotice></Layout>;
  const profile = JSON.parse(draft.profile_json) as CreatorProfile;
  return <Layout>
    <ApplyHeading job={job} />
    <section className={`${applyCard} p-6 sm:p-7`}>
      <h2 className="mb-2 font-[family-name:var(--font-body)] text-xl font-semibold tracking-[-0.02em] text-warm-gray-900">Send your application to {job.company}</h2>
      <p className="mb-4 text-sm leading-relaxed text-warm-gray-600">From {profile.name}, replies to <span className="[overflow-wrap:anywhere] tabular-nums">{draft.email}</span>. Sending also signs you in, so your history and profile are saved.</p>
      <p className="mb-5 line-clamp-6 whitespace-pre-wrap break-words rounded-[8px] border border-field-line px-4 py-3 text-[15px] leading-relaxed">{draft.message}</p>
      <form method="post" action="/api/job-board/application-drafts/confirm">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="jobId" value={jobId} />
        <button type="submit" className={`${primaryButton} max-sm:w-full`}>Confirm and send</button>
      </form>
    </section>
  </Layout>;
}

