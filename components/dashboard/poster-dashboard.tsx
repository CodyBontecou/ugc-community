import Link from "next/link";
import { ArrowRight, BarChart3, Megaphone, Plus } from "lucide-react";
import { RoleSwitch } from "@/components/dashboard/role-choice";
import { posterJobStatus, type PosterSummary } from "@/lib/job-board/dashboard-role";

const card = "rounded-[28px] border border-warm-gray-200 bg-surface p-5 sm:p-8";

/** /dashboard for people who post jobs: listing counts, recent listings, and links to post and to analytics. */
export function PosterDashboard({ firstName, summary }: { firstName: string; summary: PosterSummary | null }) {
  return (
    <div className="mx-auto min-w-0 max-w-5xl space-y-6 sm:space-y-8" data-testid="poster-dashboard">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-warm-gray-500">Your job postings</p>
          <h1 className="break-words text-3xl sm:text-4xl">Hey {firstName}!</h1>
          <p className="mt-2 text-warm-gray-600">Post jobs, track interest, and find the right creators.</p>
        </div>
        <Link href="/post-job" className="primary-action inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-coral to-rose px-6 py-3 font-medium text-white"><Plus size={18} aria-hidden="true" />Post a job</Link>
      </div>

      {summary === null ? (
        <section role="alert" className={card}><h2 className="text-2xl">Your postings are temporarily unavailable</h2><p className="mt-2 text-sm text-warm-gray-600">Please try again shortly. Your listings are still saved.</p></section>
      ) : summary.total === 0 ? (
        <section aria-labelledby="first-job-heading" className={card}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-peach-100 text-rose"><Megaphone size={22} aria-hidden="true" /></div>
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-warm-gray-500">Get started</p>
              <h2 id="first-job-heading" className="mb-2 text-2xl sm:text-3xl">Post your first job</h2>
              <ol className="mt-3 space-y-2 text-sm text-warm-gray-700">
                <li><span className="font-medium">1.</span> Describe the brief, pay and deliverables. Posting is free.</li>
                <li><span className="font-medium">2.</span> We review it, then publish it to the job board.</li>
                <li><span className="font-medium">3.</span> Creators apply by email, and you see views and applications here.</li>
              </ol>
              <Link href="/post-job" className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-warm-gray-200 px-5 py-2 text-sm font-medium text-warm-gray-700 hover:bg-peach-100">Write a job post<ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>
      ) : <>
        <div className="grid gap-4 sm:grid-cols-3">
          {([["Total listings", summary.total], ["Live now", summary.published], ["Awaiting review", summary.pending]] as const).map(([label, value]) => (
            <section key={label} className="rounded-2xl border border-warm-gray-200 bg-surface p-5"><h2 className="text-sm text-warm-gray-600">{label}</h2><p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p></section>
          ))}
        </div>
        <section aria-labelledby="recent-postings-heading" className={card}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 id="recent-postings-heading" className="text-2xl sm:text-3xl">Recent listings</h2>
            <Link href="/dashboard/postings" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-rose"><BarChart3 size={16} aria-hidden="true" />Analytics for all listings</Link>
          </div>
          <ul className="divide-y divide-warm-gray-100">{summary.jobs.map(job => (
            <li key={job.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0 [overflow-wrap:anywhere]">
              <div className="min-w-0 flex-1">
                <Link href={`/dashboard/postings?job=${encodeURIComponent(job.id)}`} className="inline-flex min-h-11 items-center font-medium text-warm-gray-900 underline underline-offset-4">{job.title}</Link>
                <p className="text-sm text-warm-gray-600">{job.company} · <time dateTime={job.created_at}>{job.created_at.slice(0, 10)}</time></p>
              </div>
              <span className="rounded-full bg-warm-gray-100 px-3 py-2 text-xs">{posterJobStatus(job)}</span>
            </li>
          ))}</ul>
          {summary.total > summary.jobs.length && <p className="mt-4 text-sm"><Link href="/dashboard/postings" className="inline-flex min-h-11 items-center text-rose underline underline-offset-4">See all {summary.total} listings</Link></p>}
        </section>
      </>}

      <section aria-labelledby="find-creators-heading" className={card}>
        <h2 id="find-creators-heading" className="text-2xl">Looking for creators directly?</h2>
        <p className="mt-2 max-w-2xl text-sm text-warm-gray-600">Browse creators who’ve made their profile public, with their work links and niches.</p>
        <Link href="/ugc-creators" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-warm-gray-200 px-5 py-2 text-sm font-medium text-warm-gray-700 hover:bg-peach-100">Browse creators<ArrowRight size={16} aria-hidden="true" /></Link>
      </section>

      <p className="text-center"><RoleSwitch current="brand" /></p>
    </div>
  );
}
