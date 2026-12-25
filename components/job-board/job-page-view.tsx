import type { ReactNode } from "react";
import { Check, CircleSlash, ExternalLink, Share2, X } from "lucide-react";
import type { JobStats, ShowcaseJob } from "@/lib/job-board/showcase";
import type { PublicJob } from "@/lib/job-board/job-page";
import { payFigure, totalLabel, videosLabel } from "@/lib/job-board/showcase-display";
import { Shell } from "@/components/showcase/shell";
import { BrandTile, JobCard } from "@/components/showcase/home";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { ApplyHeading, ApplyNotice, primaryButton } from "@/components/job-board/apply-panels";
import { PayType, shortDate } from "@/components/job-board/pay-type";
import { applicantCountries } from "@/lib/job-board/countries";
import { APPLY_LINK_REL, applyOptions, safeLink } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { jobPostingData, jsonLd, remoteStatement } from "@/lib/seo/job-posting";
import { EmailSignup } from "@/components/email/email-signup";
import { companyPath } from "@/lib/job-board/company-path";
import { JobTags, SaveJobButton } from "@/components/job-board/job-meta";
import { ReportJob } from "@/components/job-board/report-job";
import { ExampleVideos } from "@/components/job-board/example-videos";

// The job page's markup, shared by the Next page (app/jobs/[jobId]/page.tsx, signed-in visitors) and the public
// Worker (lib/public-site/response.tsx, signed-out visitors), so neither has to load Next to show a job.
// No session, database or client components here: the Worker renders it with renderToStaticMarkup.

/** Most visitors come from an AI answer, click Apply (a new tab) and leave: ask right beside that button. */
const NEXT_JOB_COPY = { title: "Get the next job like this", body: "Every new reviewed UGC job by email on Mondays, with pay and closing dates up front." };

/** Title and description for the page head; Next's generateMetadata and the Worker's head both use it. */
export function jobPageMeta(job: PublicJob) {
  const pay = compensationSummary(job.compensation_text, job.compensation_type);
  const summary = job.description.replace(/\s+/g, " ").trim();
  const full = `${pay.replace(/\.$/, "")}. ${summary}`;
  const description = full.length <= 158 ? full : `${full.slice(0, 157).replace(/\s+\S*$/, "")}…`;
  // Many brands already put their name in the job title; don't repeat it.
  const named = job.title.toLowerCase().includes(job.company.toLowerCase().trim()) ? job.title : `${job.title} at ${job.company}`;
  const title = `${named} — UGC job`;
  // A closed listing stays readable for the people sent to it, but leaves search results: noindex, links still followed.
  return { title: job.closed ? `Closed: ${title}` : title, description, canonical: `/jobs/${job.id}`, robots: job.closed ? "noindex, follow" : null };
}

/** What a signed-out visitor sees in the Apply pop-up of a quick-apply job. */
export function SignedOutApply({ job }: { job: PublicJob }) {
  return <><ApplyHeading job={job} /><ApplyNotice title="Apply in a couple of minutes" actions={<a href={`/jobs/${job.id}/apply`} className={primaryButton}>Start your application</a>}>Write a short note and add a link to your work. No password: we email you one link to confirm, then it goes to {job.company}.</ApplyNotice></>;
}

/** Under the lede of a closed listing: it's over, and where to go instead. */
function ClosedNotice({ company, closes }: { company: string; closes: string | null }) {
  return <p role="status" data-job-closed="" className="mt-4 flex max-w-[680px] items-start gap-2.5 rounded-[10px] border border-field-line bg-peach-100 px-3.5 py-3 text-[14px] leading-[1.5] text-warm-gray-900">
    <CircleSlash size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
    <span><strong className="font-semibold">This job is closed{closes ? ` (since ${closes})` : ""}.</strong> {company} isn’t taking applications for it anymore. The open jobs below are taking applications now.</span>
  </p>;
}

export interface JobPageData { job: PublicJob; saved: boolean; stats: JobStats | null; more: ShowcaseJob[]; applyPanel: ReactNode }

export function JobPageView({ job, saved, stats, more, applyPanel, now, session }: JobPageData & { now: string; session?: boolean }) {
  const countries = applicantCountries(job.applicant_countries);
  const closed = Boolean(job.closed);
  // No JobPosting markup once it's closed: Google drops expired postings from job search either way.
  const structured = closed ? null : jobPostingData(job);
  // Quick apply and the brand's own page can both be on: quick apply is then the one primary button.
  const { quick, site: applicationUrl, how } = applyOptions(job);
  const reviewed = shortDate(job.verified_at || job.published_at);
  const closes = shortDate(job.closing_at);
  const pay = payFigure(job), total = totalLabel(job);
  const website = job.company_website ? safeLink(job.company_website) : null;
  const button = "inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] px-4 text-sm font-semibold";
  const applyButton = (extra = "") => closed ? null : quick
    ? <a href={`/jobs/${job.id}/apply`} data-open-dialog="apply-dialog" aria-haspopup="dialog" className={`primary-action ${button} ${extra}`}>Apply now</a>
    : applicationUrl
      ? <a href={applicationUrl} target="_blank" rel={APPLY_LINK_REL} className={`primary-action ${button} ${extra}`}>Apply now<ExternalLink size={14} aria-hidden="true" /></a>
      : null;
  // Under the title: pay, closing date and how the listing ranks (this was the hiring banner).
  const facts = [pay.numeric ? `Pays ${pay.value} per video` : null, closes ? `${closed ? "Closed" : "Closes"} ${closes}` : null,
    !closed && stats?.payRank ? `#${stats.payRank} by pay of ${stats.openJobs}` : null].filter(Boolean) as string[];
  const secondary = `${button} border border-field-line bg-surface font-medium text-warm-gray-900 hover:bg-peach-100`;
  const cards: [string, string, string][] = [
    ["Pay per video", pay.numeric ? pay.value : pay.value, pay.numeric ? "Guaranteed" : compensationSummary(job.compensation_text, job.compensation_type)],
    [job.video_period === "campaign" || !job.video_period ? "Total" : "Per month", total, total === "—" ? "Not stated" : "Pay × videos"],
    ["Videos", videosLabel(job), job.videos ? (job.video_period === "campaign" ? "In total" : `Per ${job.video_period}`) : "See deliverables"],
  ];
  const prose = "whitespace-pre-line break-words text-[14px] leading-[1.7] text-warm-gray-700";
  const card = "rounded-[14px] border border-field-line bg-surface";
  const lede = job.description.replace(/\s+/g, " ").trim();
  const insights: [string, ReactNode][] = [
    ["Deliverables", job.deliverables || "Not stated"],
    ["Pay", compensationSummary(job.compensation_text, job.compensation_type)],
    ["Eligibility", job.eligibility || "Not stated"],
    ["Usage rights", job.usage_rights || "Not stated"],
    ["Where", countries.length ? `Remote, ${remoteStatement(countries).replace(/\.$/, "")}` : "Remote"],
    closed ? ["Closed", closes || "—"] : ["Closes", closes || "Open until filled"],
    ["Reviewed", reviewed || "—"],
    ["How to apply", closed ? "Applications are closed" : how],
  ];
  const moreSection = more.length > 0 && <section aria-labelledby="more-heading" className={closed ? "mb-10" : "mt-12"}>
      <div className="mb-3 flex items-center justify-between text-[13px]">
        <h2 id="more-heading" className="font-medium text-warm-gray-600">{closed ? "Open UGC jobs you can apply to now" : "More UGC jobs"}</h2>
        <a href="/jobs" className="text-warm-gray-600 hover:text-warm-gray-900">View all ›</a>
      </div>
      <ul className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3">{more.map(other => <JobCard key={other.id} job={other} now={now} fluid />)}</ul>
    </section>;
  return <Shell session={session}>
  <div className="mx-auto max-w-5xl px-4 py-6 @container md:py-8">
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />}
    <nav aria-label="Breadcrumb" className="mb-6 flex min-w-0 items-center gap-2 text-[13px] text-warm-gray-600">
      <a href="/" className="inline-flex items-center gap-1.5 font-bold hover:text-warm-gray-900">
        {/* eslint-disable-next-line @next/next/no-img-element -- Static public asset. */}
        <img src="/brand/icon.svg" alt="" width={16} height={16} />ugc.community
      </a>
      <span aria-hidden="true">›</span><a href="/jobs" className="hover:text-warm-gray-900">Jobs</a>
      <span aria-hidden="true">›</span>{job.company_slug ? <a href={companyPath(job.company_slug)} className="truncate hover:text-warm-gray-900">{job.company}</a> : <span className="truncate text-warm-gray-900">{job.company}</span>}
    </nav>

    <header className="mb-8 flex flex-wrap items-start gap-5">
      <BrandTile company={job.company} logo={job.company_logo} size={64} eager />
      <div className="min-w-0 flex-[1_1_360px]">
        <h1 className="flex flex-wrap items-center gap-2 break-words text-[clamp(1.75rem,4vw,2.25rem)] font-bold leading-[1.1] tracking-[-0.03em]">{job.title}{reviewed && <span title={`Reviewed ${reviewed}`} className="inline-flex size-6 items-center justify-center rounded-full bg-[#1F9D55] text-white"><Check size={14} strokeWidth={3} aria-hidden="true" /><span className="sr-only">Reviewed {reviewed}</span></span>}</h1>
        {/* Every item has a "·" before it in the -ml-4 gutter; overflow-hidden clips the one that starts each line. */}
        <div className="mt-1 overflow-hidden text-[14px] text-warm-gray-600">
          <p className="-ml-4 flex flex-wrap gap-y-0.5">
            {[<>{job.company_slug ? <a href={companyPath(job.company_slug)} className="underline-offset-4 hover:text-warm-gray-900 hover:underline">{job.company}</a> : job.company}</>, ...facts].map((item, index) =>
              <span key={index} className="relative pl-4 before:absolute before:left-[0.3rem] before:content-['·']">{item}</span>)}
          </p>
        </div>
        <p className="mt-3 line-clamp-3 max-w-[680px] text-[15px] leading-[1.6] text-warm-gray-700">{lede}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2"><PayType type={job.compensation_type} /><JobTags job={job} /></div>
        {/* Under the tags so the title keeps the full width. Apply is the one primary button; the rest are secondary. */}
        {closed && <ClosedNotice company={job.company} closes={closes} />}
        <div data-analytics-job-id={job.id} className="mt-5 flex flex-wrap gap-2">
          {closed ? <a href="/jobs" className={`primary-action ${button}`}>See open UGC jobs</a> : applyButton()}
          {!closed && <SaveJobButton jobId={job.id} saved={saved} />}
          <button type="button" data-share="" className={secondary}><Share2 size={14} aria-hidden="true" /><span data-share-label="">Share</span></button>
          {website && <a href={website} target="_blank" rel="noopener nofollow" className={secondary}>Visit<ExternalLink size={14} aria-hidden="true" /></a>}
        </div>
      </div>
    </header>

    {/* Closed: the open jobs come before the old brief, since that's what a visitor can still act on. */}
    {closed && moreSection}

    <dl className="mb-4 grid grid-cols-3 gap-3">
      {cards.map(([term, value, note]) => <div key={term} className={`min-w-0 px-4 py-4 ${card}`}>
        <dt className="text-[13px] text-warm-gray-600">{term}</dt>
        <dd className={`mt-1.5 truncate font-bold tabular-nums tracking-[-0.02em] ${value.length > 10 ? "text-lg" : "text-[26px]"}`}>{value}</dd>
        {note && <dd className="mt-0.5 line-clamp-2 text-xs text-warm-gray-500">{note}</dd>}
      </div>)}
    </dl>

    <section aria-labelledby="insights-heading" className={`mb-4 p-5 sm:p-6 ${card}`}>
      <h2 id="insights-heading" className="mb-5 text-[16px] font-bold">Job details</h2>
      <dl className="grid gap-x-10 gap-y-5 @xl:grid-cols-2">
        {insights.map(([term, value]) => <div key={term} className="min-w-0">
          <dt className="mb-1 text-[11px] font-medium tracking-[0.06em] text-warm-gray-500">{term.toUpperCase()}</dt>
          <dd className="whitespace-pre-line break-words text-[14px] leading-[1.6] text-warm-gray-900">{value}</dd>
        </div>)}
      </dl>
    </section>

    <section aria-labelledby="brief-heading" className={`mb-4 p-5 sm:p-6 ${card}`}>
      <h2 id="brief-heading" className="mb-3 text-[16px] font-bold">{closed ? `The brief from ${job.company} (closed)` : `The brief from ${job.company}`}</h2>
      <p className={prose}>{job.description}</p>
      {job.compensation_text && <><h3 className="mb-2 mt-6 text-[14px] font-bold">Compensation details</h3><p className={prose}>{job.compensation_text}</p></>}
      <ExampleVideos json={job.example_videos} company={job.company} />
      <div data-analytics-job-id={job.id} className="mt-6 flex flex-wrap items-center gap-3 border-t border-field-line pt-5">
        {closed ? <p className="text-sm text-warm-gray-700">This job is closed. {job.company} no longer takes applications for it.</p>
          : applyButton("h-11 px-6 text-[15px]") ?? <p className="text-sm text-warm-gray-700">This listing has no application link. Report it below and we’ll fix or close it.</p>}
        {!closed && quick && applicationUrl && <a href={applicationUrl} target="_blank" rel={APPLY_LINK_REL} className={`${button} h-11 border border-field-line bg-surface font-medium text-warm-gray-900 hover:bg-peach-100`}>Or apply on {job.company}’s site<ExternalLink size={14} aria-hidden="true" /></a>}
        <span className="text-[12px] text-warm-gray-600">{closed ? "" : quick ? `Quick apply sends your saved profile and a short note to ${job.company} by email.` : applicationUrl ? `${job.company} takes applications on its own site.` : ""}</span>
      </div>
      <p className="mt-5 text-xs text-warm-gray-600">Terms provided by the brand. The employer is not independently verified. Never pay to apply for a job.</p>
      <div className="mt-1"><ReportJob jobId={job.id} /></div>
    </section>

    {!closed && moreSection}
    <div className="mt-12"><EmailSignup source="job" variant="card" copy={NEXT_JOB_COPY} /></div>
    <ShellFooter />
  </div>
  {applyPanel && !closed && <dialog id="apply-dialog" data-backdrop-close="" aria-label={`Apply to ${job.title}`} className="m-auto w-[min(720px,calc(100vw-24px))] max-w-none rounded-[22px] bg-transparent p-0 text-warm-gray-900 backdrop:bg-[rgba(26,22,20,0.5)] backdrop:backdrop-blur-[2px] dark:backdrop:bg-black/65 max-sm:mb-0 max-sm:w-full">
    <div className="bg-field-line-strong rounded-[22px] p-px max-sm:rounded-b-none max-sm:pb-0"><div data-analytics-job-id={job.id} className="relative max-h-[min(90vh,860px)] overflow-y-auto rounded-[20px] bg-surface p-5 pt-12 sm:p-8 sm:pt-12 max-sm:rounded-b-none">
      <form method="dialog" className="absolute right-2.5 top-2.5"><button aria-label="Close" className="grid size-11 place-items-center rounded-full text-warm-gray-600 hover:bg-peach-100 hover:text-warm-gray-900"><X size={20} aria-hidden="true" /></button></form>
      {applyPanel}
    </div></div>
  </dialog>}
  </Shell>;
}
