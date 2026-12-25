import { notFound, redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { VISIBLE, visibleBindings } from "@/lib/job-board/search";
import type { BoardJob } from "@/lib/job-board/model";
import { ApplyHeading, ApplyPanel } from "@/components/job-board/apply-panel";
import { ApplyNotice, primaryButton } from "@/components/job-board/apply-panels";
import { ApplyLayout } from "@/components/job-board/apply-layout";
import { ApplicationForm } from "@/components/job-board/application-form";
import { starterProfile } from "@/lib/job-board/profiles";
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
    // A published job past its closing date keeps its page (marked closed); send the visitor there, not to a 404.
    if (!open) return job?.status === "published" && job.published_at ? redirect(`/jobs/${jobId}`) : notFound();
    // Write first, confirm last: a quick-apply listing takes the application now and emails one link that confirms
    // the address, signs in and sends it (lib/job-board/application-drafts.ts).
    if (job!.application_email) return <ApplyLayout back={back} job={job}><ApplicationForm jobId={jobId} company={job!.company} jobTitle={job!.title} email="" profile={starterProfile({ name: "", link: "", niches: "" })} guest unlisted signInHref={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} /></ApplyLayout>;
    return <ApplyLayout back={back} job={job}><ApplyHeading job={job!} /><ApplyNotice title="Sign in to apply" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}/apply`)}`} className={primaryButton}>Sign in with email</a>}>We’ll email you a sign-in link. You’ll come straight back to this job.</ApplyNotice></ApplyLayout>;
  }
  const panel = await ApplyPanel({ db, job, open, jobId, now });
  if (!panel) notFound();
  return <ApplyLayout back={back} job={open ? job : null}>{panel}</ApplyLayout>;
}
