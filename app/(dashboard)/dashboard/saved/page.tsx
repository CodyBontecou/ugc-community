import Link from "next/link";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { PAY_LABELS } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { savedJobs } from "@/lib/job-board/saved";
export const dynamic = "force-dynamic";
export const metadata = { title: "Saved jobs — ugc.community", robots: { index: false, follow: false } };

export default async function SavedJobsPage() {
  const session = await getServerSession();
  if (!session) return null; // Dashboard layout handles sign-in and account status.
  let jobs;
  try { jobs = await savedJobs((await boardBindings()).JOB_BOARD, session.user.id); }
  catch { return <section role="alert" className="rounded-2xl border border-warm-gray-200 bg-surface p-6"><h1 className="text-2xl">Saved jobs are temporarily unavailable</h1><p className="mt-3 text-sm text-warm-gray-600">Please try again shortly.</p></section>; }
  return <section className="space-y-6">
    <div><h1 className="text-3xl">Saved jobs</h1><p className="mt-2 text-sm text-warm-gray-600">Jobs you saved from the board. Closed listings stay here, marked closed, until you remove them.</p></div>
    {!jobs.length ? <div className="rounded-2xl border border-warm-gray-200 bg-surface p-6 text-sm text-warm-gray-700">No saved jobs yet. Open a job and choose <strong>Save</strong> to keep it here. <Link href="/jobs" className="ml-1 font-medium text-rose-deep underline underline-offset-4">Browse jobs</Link></div>
      : <ul className="divide-y divide-warm-gray-100 rounded-2xl border border-warm-gray-200 bg-surface">{jobs.map(job => <li key={job.id} className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0">
          {job.open ? <a href={`/jobs/${job.id}`} className="block break-words font-semibold text-warm-gray-900 underline-offset-4 hover:underline">{job.title}</a> : <span className="block break-words font-semibold text-warm-gray-500">{job.title}</span>}
          <span className="block text-sm text-warm-gray-600">{job.company} · {job.open ? `${compensationSummary(job.compensation_text, job.compensation_type)} · ${PAY_LABELS[job.compensation_type]}` : "Closed"}</span>
          {job.open && job.closing_at ? <span className="block text-xs text-warm-gray-600">Closes {job.closing_at.slice(0, 10)} (UTC)</span> : null}
        </div>
        <form method="post" action="/api/job-board/saved"><input type="hidden" name="jobId" value={job.id} /><input type="hidden" name="action" value="remove" /><input type="hidden" name="return" value="saved" />
          <button className="inline-flex min-h-10 items-center rounded-full border border-warm-gray-200 px-4 text-sm font-medium hover:bg-peach-100">Remove</button></form>
      </li>)}</ul>}
  </section>;
}
