import { cache, type ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { jobStats, moreJobs } from "@/lib/job-board/showcase";
import { showcaseData } from "@/lib/public-site/feed";
import { DialogScript } from "@/components/showcase/dialog-script";
import { ShowcaseScript } from "@/components/showcase/rail-script";
import { ApplyPanel } from "@/components/job-board/apply-panel";
import { ApplyNotice, primaryButton } from "@/components/job-board/apply-panels";
import { boardBindings } from "@/lib/job-board/access";
import { publicJob } from "@/lib/job-board/job-page";
import { getServerSession } from "@/lib/auth/session";
import { isSaved } from "@/lib/job-board/saved";
import { JobPageView, SignedOutApply, jobPageMeta } from "@/components/job-board/job-page-view";

// Public and indexable: anyone, signed in or not, reads the full brief here. Closed or expired jobs 404,
// which is how Google expects a job posting to be taken down.
// Signed-out visitors get the same page from the public Worker (lib/public-site/response.tsx) without loading Next;
// this route serves signed-in visitors, client navigations and jobs the Worker hands back (not found).
export const dynamic = "force-dynamic";

const loadJob = cache(async (jobId: string) => publicJob((await boardBindings()).JOB_BOARD, jobId));

export async function generateMetadata({ params }: { params: Promise<{ jobId: string }> }): Promise<Metadata> {
  const job = await loadJob((await params).jobId);
  if (!job) return { title: "Job not found — ugc.community", robots: { index: false } };
  const { title, description, canonical } = jobPageMeta(job);
  return {
    title, description,
    alternates: { canonical },
    openGraph: { title, description, url: `https://ugc.community${canonical}`, type: "website" },
  };
}

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const job = await loadJob((await params).jobId);
  if (!job) notFound();
  const db = (await boardBindings()).JOB_BOARD, now = new Date().toISOString();
  const session = await getServerSession().catch(() => null);
  const [saved, stats, shown, more] = await Promise.all([
    session ? isSaved(db, session.user.id, job.id).catch(() => false) : false,
    jobStats(db, job).catch(() => null),
    showcaseData(db, false).catch(() => null),
    moreJobs(db, job.id, 3, now).catch(() => []),
  ]);
  // Quick apply opens in a pop-up (v3 "Job", after TrustMRR's Contact seller). Link jobs go straight to the brand.
  let applyPanel: ReactNode = null;
  if (job.email_apply_enabled) {
    applyPanel = session
      ? await ApplyPanel({ db, job, open: true, jobId: job.id, now }).catch(() => null) ?? <ApplyNotice title="Apply on the apply page" actions={<a href={`/jobs/${job.id}/apply`} className={primaryButton}>Continue</a>}>We couldn’t load quick apply here.</ApplyNotice>
      : <SignedOutApply job={job} />;
  }
  return <>
    <JobPageView job={job} saved={saved} stats={stats} pool={shown?.pool || null} more={more} applyPanel={applyPanel} now={now} />
    <DialogScript /><ShowcaseScript />
  </>;
}
