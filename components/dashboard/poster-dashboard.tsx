import Link from "next/link";
import { ArrowRight, BarChart3, Plus } from "lucide-react";
import { RoleSwitch } from "@/components/dashboard/role-choice";
import { dashCard, dashPrimary, dashSecondary } from "@/components/dashboard/dashboard-shell";
import { shortDate } from "@/components/job-board/pay-type";
import { posterJobStatus, type PosterSummary } from "@/lib/job-board/dashboard-role";
import { ListingPills } from "@/components/job-board/listing-status";

/** Views and apply clicks per listing over the last 30 days; null when analytics couldn't load. */
export type PosterStats = { clicks: number; byJob: Record<string, { views: number; clicks: number }> } | null;

const LIVE = "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]";
const pill = "inline-flex h-6 items-center whitespace-nowrap rounded-full px-2 text-xs font-medium";
const count = (value: number | undefined) => value === undefined ? "—" : value.toLocaleString("en-US");

/** /dashboard for people who post jobs: listing counts, recent listings, and links to post and to analytics. */
export function PosterDashboard({ firstName, summary, stats = null }: { firstName: string; summary: PosterSummary | null; stats?: PosterStats }) {
  const now = new Date().toISOString();
  const empty = summary?.total === 0;
  const intro = !summary ? "Your listings at a glance." : empty ? "Post a job and creators can start applying once it’s approved."
    : `Your listings at a glance. ${summary.published === 1 ? "One is live" : `${summary.published} are live`}${summary.pending ? ` and ${summary.pending === 1 ? "one is" : `${summary.pending} are`} waiting for review` : ""}.`;

  return (
    <div className="min-w-0" data-testid="poster-dashboard">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="mb-1.5 break-words text-[36px] leading-[1.05] tracking-[-0.035em]">Hey {firstName}</h1>
          <p className="text-[15px] text-warm-gray-600">{intro}</p>
        </div>
        {!empty && <Link href="/post-job" className={dashPrimary}><Plus size={16} aria-hidden="true" />Post a job</Link>}
      </div>

      {summary === null ? (
        <section role="alert" className={`${dashCard} border-[#F5C2C4] p-7 dark:border-[#5A2A2D]`}>
          <h2 className="mb-1.5 text-[19px]">Your postings are temporarily unavailable</h2>
          <p className="mb-4 text-sm text-warm-gray-600">Please try again shortly. Your listings are still saved.</p>
          <a href="/dashboard" className={dashSecondary}>Try again</a>
        </section>
      ) : empty ? <FirstJob /> : <>
        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
          {([["Total listings", summary.total, ""], ["Live now", summary.published, "text-[#0F6B33] dark:text-[#8FE0B5]"], ["Awaiting review", summary.pending, "text-[#7A3412] dark:text-[#FCD34D]"], ["Apply clicks, last 30 days", stats?.clicks, ""]] as const).map(([label, value, tone]) => (
            <section key={label} className={`${dashCard} px-5 py-[18px]`}>
              <h2 className="text-[13px] font-medium tracking-normal text-warm-gray-600">{label}</h2>
              <p className={`mt-2 font-mono text-[32px] font-medium tracking-[-0.02em] ${tone}`}>{count(value)}</p>
            </section>
          ))}
        </div>
        <div className="flex flex-wrap items-start gap-6">
          <section aria-labelledby="recent-postings-heading" className={`${dashCard} min-w-0 flex-[999_1_600px] overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-field-line px-[22px] py-2">
              <h2 id="recent-postings-heading" className="text-[17px]">Recent listings</h2>
              <Link href="/dashboard/postings" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-900 underline-offset-4 hover:underline"><BarChart3 size={15} aria-hidden="true" />Analytics for all listings</Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <caption className="sr-only">Your most recent listings, with views and apply clicks from the last 30 days</caption>
                <thead><tr className="text-left text-xs text-warm-gray-500">
                  <th scope="col" className="px-[22px] py-2.5 font-medium">Listing</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Posted</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Views</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">Apply clicks</th>
                  <th scope="col" className="px-[22px] py-2.5 font-medium">Status</th>
                </tr></thead>
                <tbody>{summary.jobs.map(job => {
                  const status = posterJobStatus(job, now), row = stats?.byJob[job.id];
                  return <tr key={job.id} className="border-t border-[#F4EAE5] hover:bg-warm-white dark:border-field-line">
                    <td className="px-[22px] py-3.5 [overflow-wrap:anywhere]"><Link href={`/dashboard/postings?job=${encodeURIComponent(job.id)}`} className="font-medium text-warm-gray-900 hover:underline">{job.title}</Link><span className="block text-[13px] text-warm-gray-500">{job.company}</span></td>
                    <td className="whitespace-nowrap px-3 py-3.5 font-mono text-warm-gray-600"><time dateTime={job.created_at}>{shortDate(job.created_at)}</time></td>
                    <td className="px-3 py-3.5 text-right font-mono">{status === "Awaiting review" || status === "Needs changes" || status === "Not approved" ? "—" : count(row?.views)}</td>
                    <td className="px-3 py-3.5 text-right font-mono">{status === "Awaiting review" || status === "Needs changes" || status === "Not approved" ? "—" : count(row?.clicks)}</td>
                    <td className="px-[22px] py-3.5"><ListingPills job={{ status: job.status, closingAt: job.closing_at, featuredUntil: job.featured_until }} now={now} compact /></td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            {summary.total > summary.jobs.length && <p className="border-t border-field-line bg-warm-white px-[22px] py-3 text-sm"><Link href="/dashboard/postings" className="text-warm-gray-900 underline underline-offset-4">See all <span className="font-mono">{summary.total}</span> listings</Link></p>}
          </section>
          <aside className="flex w-full min-w-0 flex-[1_1_300px] flex-col gap-4 md:max-w-[380px]">
            <section className={`${dashCard} px-[22px] py-5`}>
              <h2 className="mb-1.5 text-[17px]">Get more applicants</h2>
              <p className="mb-3.5 text-sm text-warm-gray-600">Featured listings sit at the top of the job feed for 14 days and lead the Monday jobs email.</p>
              <Link href="/dashboard/postings" className={dashSecondary}>Feature a listing</Link>
            </section>
            <BrowseCreators />
          </aside>
        </div>
      </>}

      {empty && <section className={`${dashCard} mt-4 flex flex-wrap items-center justify-between gap-4 px-6 py-5`}>
        <span><span className="block text-base font-semibold">Looking for creators directly?</span><span className="block text-sm text-warm-gray-600">Browse creators who’ve made their profile public.</span></span>
        <Link href="/ugc-creators" className={dashSecondary}>Browse creators</Link>
      </section>}

      <p className="mt-8 text-center"><RoleSwitch current="brand" /></p>
    </div>
  );
}

function BrowseCreators() {
  return <section className={`${dashCard} px-[22px] py-5`}>
    <h2 className="mb-1.5 text-[17px]">Looking for creators directly?</h2>
    <p className="mb-3.5 text-sm text-warm-gray-600">Browse creators who’ve made their profile public, with work links and niches.</p>
    <Link href="/ugc-creators" className={dashSecondary}>Browse creators</Link>
  </section>;
}

function FirstJob() {
  const steps: [string, string][] = [
    ["Describe the brief", "Pay, deliverables, usage rights and a closing date. Posting is free."],
    ["We review it", "Every listing is checked before it reaches the job feed."],
    ["Creators apply by email", "You see views, clicks and applications here."],
  ];
  return (
    <section aria-labelledby="first-job-heading" className={`${dashCard} grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] overflow-hidden`}>
      <div className="p-6 sm:p-9">
        <h2 id="first-job-heading" className="mb-2 text-[28px] leading-[1.1] tracking-[-0.03em]">Post your first job</h2>
        <p className="mb-7 text-[15px] text-warm-gray-600">Three steps from brief to applications.</p>
        <ol className="mb-8 flex flex-col gap-5">
          {steps.map(([title, body], index) => <li key={title} className="flex gap-3.5">
            <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-[13px] ${index === 0 ? "sunset-badge" : "bg-peach-100 text-warm-gray-600"}`}>{index + 1}</span>
            <span><span className="block text-[15px] font-semibold">{title}</span><span className="block text-sm text-warm-gray-600">{body}</span></span>
          </li>)}
        </ol>
        <Link href="/post-job" className={dashPrimary}>Write a job post<ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {/* What their listing will look like in the feed. */}
      <div aria-hidden="true" className="flex items-center justify-center border-field-line bg-[linear-gradient(130deg,#FFE7A3_0%,#FFCEC4_55%,#FFB8CC_100%)] p-8 dark:bg-none dark:bg-warm-white">
        <div className="flex w-full max-w-[340px] flex-col gap-2.5">
          <div className="rounded-[12px] border border-field-line bg-surface px-[18px] py-4 shadow-[0_12px_30px_-18px_rgba(122,52,18,0.4)]">
            <span className="mb-0.5 block text-sm font-semibold text-warm-gray-900">Your job title</span>
            <span className="mb-3.5 block text-xs text-warm-gray-500">Your brand · Deliverables</span>
            <div className="flex items-center justify-between"><span className="font-mono text-[13px] font-medium text-warm-gray-900">$ pay</span><span className={`${pill} ${LIVE}`}>Live</span></div>
          </div>
          <div className="h-[62px] rounded-[12px] border border-dashed border-field-line-strong bg-white/60 dark:bg-surface/40" />
          <div className="h-[62px] rounded-[12px] border border-dashed border-field-line-strong bg-white/35 dark:bg-surface/20" />
        </div>
      </div>
    </section>
  );
}
