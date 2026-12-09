import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { Check, ExternalLink, Share2, X } from "lucide-react";
import { jobStats, moreJobs } from "@/lib/job-board/showcase";
import { brandSwatch, payFigure, totalLabel, videosLabel } from "@/lib/job-board/showcase-display";
import { showcaseData } from "@/lib/public-site/feed";
import { Shell } from "@/components/showcase/rail";
import { BrandTile, JobCard } from "@/components/showcase/home";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { JobStatsChart } from "@/components/showcase/job-stats";
import { DialogScript } from "@/components/showcase/dialog-script";
import { ShowcaseScript } from "@/components/showcase/rail-script";
import { ApplyHeading, ApplyPanel } from "@/components/job-board/apply-panel";
import { ApplyNotice, primaryButton } from "@/components/job-board/apply-panels";
import { PayType, shortDate } from "@/components/job-board/pay-type";
import { boardBindings } from "@/lib/job-board/access";
import { publicJob } from "@/lib/job-board/job-page";
import { applicantCountries } from "@/lib/job-board/model";
import { APPLY_LINK_REL, applyLink, goPath, safeLink } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { jobPostingData, jsonLd, remoteStatement } from "@/lib/seo/job-posting";
import { EmailSignup } from "@/components/email/email-signup";

import { getServerSession } from "@/lib/auth/session";
import { companyPath } from "@/lib/job-board/company-path";
import { isSaved } from "@/lib/job-board/saved";
import { JobTags, SaveJobButton } from "@/components/job-board/job-meta";
import { ReportJob } from "@/components/job-board/report-job";
import { ExampleVideos } from "@/components/job-board/example-videos";

// Public and indexable: anyone, signed in or not, reads the full brief here. Closed or expired jobs 404,
// which is how Google expects a job posting to be taken down.
export const dynamic = "force-dynamic";

/** Most visitors come from an AI answer, click Apply (a new tab) and leave: ask right beside that button. */
const NEXT_JOB_COPY = { title: "Get the next job like this", body: "Every new reviewed UGC job by email on Mondays, with pay and closing dates up front." };

const loadJob = cache(async (jobId: string) => publicJob((await boardBindings()).JOB_BOARD, jobId));

export async function generateMetadata({ params }: { params: Promise<{ jobId: string }> }): Promise<Metadata> {
  const job = await loadJob((await params).jobId);
  if (!job) return { title: "Job not found — ugc.community", robots: { index: false } };
  const pay = compensationSummary(job.compensation_text, job.compensation_type);
  const summary = job.description.replace(/\s+/g, " ").trim();
  const full = `${pay.replace(/\.$/, "")}. ${summary}`;
  const description = full.length <= 158 ? full : `${full.slice(0, 157).replace(/\s+\S*$/, "")}…`;
  // Many brands already put their name in the job title; don't repeat it.
  const named = job.title.toLowerCase().includes(job.company.toLowerCase().trim()) ? job.title : `${job.title} at ${job.company}`;
  const title = `${named} — UGC job`;
  return {
    title, description,
    alternates: { canonical: `/jobs/${job.id}` },
    openGraph: { title, description, url: `https://ugc.community/jobs/${job.id}`, type: "website" },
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
      : <><ApplyHeading job={job} /><ApplyNotice title="Sign in to apply" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${job.id}/apply`)}`} className={primaryButton}>Sign in with email</a>}>We’ll email you a sign-in link that brings you straight to the application. Your profile and a short note go to {job.company} by email.</ApplyNotice></>;
  }
  const countries = applicantCountries(job.applicant_countries);
  const structured = jobPostingData(job);
  const applicationUrl = applyLink(job.application_url, job.id) ? goPath(job.id) : null;
  const reviewed = shortDate(job.verified_at || job.published_at);
  const closes = shortDate(job.closing_at);
  const swatch = brandSwatch(job.company), pay = payFigure(job), total = totalLabel(job);
  const website = job.company_website ? safeLink(job.company_website) : null;
  const button = "inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] px-4 text-sm font-semibold";
  const applyButton = (extra = "") => job.email_apply_enabled
    ? <a href={`/jobs/${job.id}/apply`} data-open-dialog="apply-dialog" aria-haspopup="dialog" className={`primary-action ${button} ${extra}`}>Apply now</a>
    : applicationUrl
      ? <a href={applicationUrl} target="_blank" rel={APPLY_LINK_REL} className={`primary-action ${button} ${extra}`}>Apply now<ExternalLink size={14} aria-hidden="true" /></a>
      : null;
  const chip = "inline-flex h-7 items-center rounded-full bg-surface/80 px-2.5 text-[13px] text-warm-gray-700 dark:bg-black/30";
  const cards: [string, string, string][] = [
    ["Pay per video", pay.numeric ? pay.value : pay.value, pay.numeric ? "Guaranteed" : compensationSummary(job.compensation_text, job.compensation_type)],
    [job.video_period === "campaign" || !job.video_period ? "Total" : "Per month", total, total === "—" ? "Not stated" : "Pay × videos"],
    ["Videos", videosLabel(job), job.videos ? (job.video_period === "campaign" ? "In total" : `Per ${job.video_period}`) : "See deliverables"],
    ["Apply clicks", stats ? String(stats.applies) : "—", stats ? `${stats.views} ${stats.views === 1 ? "view" : "views"} all time` : ""],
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
    ["Closes", closes || "Open until filled"],
    ["Reviewed", reviewed || "—"],
    ["How to apply", job.email_apply_enabled ? "Quick apply by email" : applicationUrl ? "On the brand’s site" : "See the brief"],
  ];
  return <><Shell pool={shown?.pool || null}>
  <div className="mx-auto max-w-5xl px-4 py-6 @container md:py-8">
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />}
    {/* The hiring banner (TrustMRR's "This startup is for sale" strip). */}
    <div style={{ "--tint": swatch.tint, "--tint-dark": swatch.tintDark, "--edge": swatch.edge, "--edge-dark": swatch.edgeDark } as CSSProperties} className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[14px] border border-[var(--edge)] bg-[var(--tint)] px-4 py-3.5 dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)] sm:px-5">
      <div className="min-w-0 flex-[1_1_360px]">
        <p className="text-[14px] font-bold text-warm-gray-900">{job.company} is hiring creators. <span className="font-normal text-warm-gray-700">{pay.numeric ? <>Pays <span className="font-bold text-warm-gray-900">{pay.value} per video</span>{total !== "—" ? ` (${total.replace("/mo", " a month")})` : ""}.</> : compensationSummary(job.compensation_text, job.compensation_type)}</span></p>
        <p className="mt-2 flex flex-wrap gap-1.5">
          {stats?.payRank && <span className={chip}>#{stats.payRank} by pay of {stats.openJobs}</span>}
          {stats && <span className={chip}>{stats.views} {stats.views === 1 ? "creator" : "creators"} saw this</span>}
          {closes && <span className={chip}>Closes {closes}</span>}
        </p>
      </div>
      <div data-analytics-job-id={job.id} className="flex shrink-0 gap-2">
        <SaveJobButton jobId={job.id} saved={saved} />
        {applyButton() ?? null}
      </div>
    </div>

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
        <p className="mt-1 text-[14px] text-warm-gray-600">{job.company_slug ? <a href={companyPath(job.company_slug)} className="underline-offset-4 hover:text-warm-gray-900 hover:underline">{job.company}</a> : job.company}</p>
        <p className="mt-3 line-clamp-3 max-w-[680px] text-[15px] leading-[1.6] text-warm-gray-700">{lede}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2"><PayType type={job.compensation_type} /><JobTags job={job} /></div>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" data-share="" className={`${button} border border-field-line bg-surface font-medium text-warm-gray-900 hover:bg-peach-100`}><Share2 size={14} aria-hidden="true" /><span data-share-label="">Share</span></button>
        {website && <a href={website} target="_blank" rel="noopener nofollow" className={`${button} bg-warm-gray-900 font-bold text-warm-white hover:opacity-90`}>Visit<ExternalLink size={14} aria-hidden="true" /></a>}
      </div>
    </header>

    <dl className="mb-4 grid grid-cols-2 gap-3 @3xl:grid-cols-4">
      {cards.map(([term, value, note]) => <div key={term} className={`min-w-0 px-4 py-4 ${card}`}>
        <dt className="text-[13px] text-warm-gray-600">{term}</dt>
        <dd className={`mt-1.5 truncate font-bold tabular-nums tracking-[-0.02em] ${value.length > 10 ? "text-lg" : "text-[26px]"}`}>{value}</dd>
        {note && <dd className="mt-0.5 line-clamp-1 text-xs text-warm-gray-500">{note}</dd>}
      </div>)}
    </dl>
    {stats && <div className="mb-4"><JobStatsChart stats={stats} /></div>}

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
      <h2 id="brief-heading" className="mb-3 text-[16px] font-bold">The brief from {job.company}</h2>
      <p className={prose}>{job.description}</p>
      {job.compensation_text && <><h3 className="mb-2 mt-6 text-[14px] font-bold">Compensation details</h3><p className={prose}>{job.compensation_text}</p></>}
      <ExampleVideos json={job.example_videos} company={job.company} />
      <div data-analytics-job-id={job.id} className="mt-6 flex flex-wrap items-center gap-3 border-t border-field-line pt-5">
        {applyButton("h-11 px-6 text-[15px]") ?? <p className="text-sm text-warm-gray-700">This listing has no application link. Report it below and we’ll fix or close it.</p>}
        <span className="text-[12px] text-warm-gray-600">{job.email_apply_enabled ? "Sends your saved profile and a short note to the brand by email." : applicationUrl ? `${job.company} takes applications on its own site.` : ""}</span>
      </div>
      <p className="mt-5 text-xs text-warm-gray-600">Terms provided by the brand. The employer is not independently verified. Never pay to apply for a job.</p>
      <div className="mt-1"><ReportJob jobId={job.id} /></div>
    </section>

    {more.length > 0 && <section aria-labelledby="more-heading" className="mt-12">
      <div className="mb-3 flex items-center justify-between text-[13px]">
        <h2 id="more-heading" className="font-medium text-warm-gray-600">More UGC jobs</h2>
        <a href="/jobs" className="text-warm-gray-600 hover:text-warm-gray-900">View all ›</a>
      </div>
      <ul className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-3">{more.map(other => <JobCard key={other.id} job={other} now={now} fluid />)}</ul>
    </section>}
    <div className="mt-12"><EmailSignup source="job" variant="card" copy={NEXT_JOB_COPY} /></div>
    <ShellFooter />
  </div>
  {applyPanel && <dialog id="apply-dialog" data-backdrop-close="" aria-label={`Apply to ${job.title}`} className="m-auto w-[min(720px,calc(100vw-24px))] max-w-none rounded-[22px] bg-transparent p-0 text-warm-gray-900 backdrop:bg-[rgba(26,22,20,0.5)] backdrop:backdrop-blur-[2px] dark:backdrop:bg-black/65 max-sm:mb-0 max-sm:w-full">
    <div className="bg-field-line-strong rounded-[22px] p-px max-sm:rounded-b-none max-sm:pb-0"><div data-analytics-job-id={job.id} className="relative max-h-[min(90vh,860px)] overflow-y-auto rounded-[20px] bg-surface p-5 pt-12 sm:p-8 sm:pt-12 max-sm:rounded-b-none">
      <form method="dialog" className="absolute right-2.5 top-2.5"><button aria-label="Close" className="grid size-11 place-items-center rounded-full text-warm-gray-600 hover:bg-peach-100 hover:text-warm-gray-900"><X size={20} aria-hidden="true" /></button></form>
      {applyPanel}
    </div></div>
  </dialog>}
  </Shell>
  <DialogScript /><ShowcaseScript />
  </>;
}
