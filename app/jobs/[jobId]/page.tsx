import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { Check, ExternalLink, Share2, X } from "lucide-react";
import { jobStats } from "@/lib/job-board/showcase";
import { brandSwatch, payFigure, totalLabel, videosLabel } from "@/lib/job-board/showcase-display";
import { showcaseData } from "@/lib/public-site/feed";
import { RailLayout } from "@/components/showcase/rail";
import { BrandTile } from "@/components/showcase/home";
import { JobStatsChart } from "@/components/showcase/job-stats";
import { DialogScript } from "@/components/showcase/dialog-script";
import { ShowcaseScript } from "@/components/showcase/rail-script";
import { ApplyHeading, ApplyPanel } from "@/components/job-board/apply-panel";
import { ApplyNotice, primaryButton } from "@/components/job-board/apply-panels";
import { Navbar, Footer } from "@/components/landing";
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
  const [saved, stats, shown] = await Promise.all([
    session ? isSaved(db, session.user.id, job.id).catch(() => false) : false,
    jobStats(db, job).catch(() => null),
    showcaseData(db, false).catch(() => null),
  ]);
  // Quick apply opens in a pop-up (v3 "Job", after TrustMRR's Contact seller). Link jobs go straight to the brand.
  let applyPanel: ReactNode = null;
  if (job.email_apply_enabled) {
    applyPanel = session
      ? await ApplyPanel({ db, job, open: true, jobId: job.id, now }).catch(() => null) ?? <ApplyNotice title="Apply on the apply page" actions={<a href={`/jobs/${job.id}/apply`} className={primaryButton}>Continue</a>}>We couldn’t load quick apply here.</ApplyNotice>
      : <><ApplyHeading job={job} /><ApplyNotice title="Sign in to apply" actions={<a href={`/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${job.id}`)}`} className={primaryButton}>Sign in with email</a>}>We’ll email you a sign-in link and bring you straight back here. Your profile and a short note go to {job.company} by email.</ApplyNotice></>;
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
  const prose = "whitespace-pre-line break-words text-[15px] leading-[1.6] text-warm-gray-700";
  return <div className="min-h-screen bg-warm-white"><Navbar />
  <RailLayout pool={shown?.pool || null}>
  {/* The hiring banner (TrustMRR's "for sale" strip). */}
  <div style={{ "--tint": swatch.tint, "--tint-dark": swatch.tintDark, "--edge": swatch.edge, "--edge-dark": swatch.edgeDark } as CSSProperties} className="border-b border-[var(--edge)] bg-[var(--tint)] dark:border-[var(--edge-dark)] dark:bg-[var(--tint-dark)]">
    <div className="mx-auto flex max-w-[1100px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4 sm:px-6">
      <div className="min-w-0 flex-[1_1_420px]">
        <p className="text-[15px] font-semibold text-warm-gray-900 sm:text-base">{job.company} is hiring. <span className="font-normal text-warm-gray-700">Pay: {pay.numeric ? <span className="font-mono font-semibold text-warm-gray-900">{pay.value} per video</span> : compensationSummary(job.compensation_text, job.compensation_type)}{pay.numeric && total !== "—" ? ` (${total.replace("/mo", " a month")})` : ""}</span></p>
        <p className="mt-2 flex flex-wrap gap-1.5">
          {stats?.payRank && <span className={chip}>#{stats.payRank} by pay of {stats.openJobs}</span>}
          {stats && <span className={chip}>{stats.views} {stats.views === 1 ? "creator" : "creators"} saw this</span>}
          {closes && <span className={chip}>Closes {closes}</span>}
        </p>
      </div>
      <div data-analytics-job-id={job.id} className="flex shrink-0 gap-2">
        <SaveJobButton jobId={job.id} saved={saved} />
        {applyButton()}
      </div>
    </div>
  </div>
  <main className="mx-auto max-w-[1100px] px-4 pb-[88px] pt-6 sm:px-6">
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />}
    <nav aria-label="Breadcrumb" className="mb-6 flex min-w-0 gap-2 text-[13px] text-warm-gray-600"><a href="/" className="hover:text-warm-gray-900">Home</a><span aria-hidden="true">/</span><a href="/jobs" className="hover:text-warm-gray-900">Jobs</a><span aria-hidden="true">/</span>{job.company_slug ? <a href={companyPath(job.company_slug)} className="hover:text-warm-gray-900">{job.company}</a> : <span>{job.company}</span>}<span aria-hidden="true">/</span><span className="truncate text-warm-gray-900">{job.title}</span></nav>

    <header className="mb-6 flex flex-wrap items-start gap-4">
      <BrandTile company={job.company} size={56} />
      <div className="min-w-0 flex-[1_1_360px]">
        <h1 className="flex flex-wrap items-center gap-2 break-words text-[clamp(1.75rem,4vw,2.25rem)] leading-[1.1] tracking-[-0.04em]">{job.title}{reviewed && <span title={`Reviewed ${reviewed}`} className="inline-flex size-6 items-center justify-center rounded-full bg-[#1F9D55] text-white"><Check size={14} strokeWidth={3} aria-hidden="true" /><span className="sr-only">Reviewed {reviewed}</span></span>}</h1>
        <p className="mt-1.5 text-base text-warm-gray-600">{job.company_slug ? <a href={companyPath(job.company_slug)} className="underline-offset-4 hover:text-warm-gray-900 hover:underline">{job.company}</a> : job.company}{countries.length > 0 && <> · Remote, {remoteStatement(countries).replace(/\.$/, "")}</>}</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2"><PayType type={job.compensation_type} /><JobTags job={job} /></div>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" data-share="" className={`${button} border border-field-line bg-surface font-medium text-warm-gray-900 hover:bg-peach-100`}><Share2 size={14} aria-hidden="true" /><span data-share-label="">Share</span></button>
        {website && <a href={website} target="_blank" rel="noopener nofollow" className={`${button} border border-field-line bg-surface font-medium text-warm-gray-900 hover:bg-peach-100`}>Visit brand<ExternalLink size={14} aria-hidden="true" /></a>}
      </div>
    </header>

    <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(([term, value, note]) => <div key={term} className="min-w-0 rounded-[14px] border border-field-line bg-surface px-4 py-3.5">
        <dt className="text-[13px] text-warm-gray-600">{term}</dt>
        <dd className={`mt-1 truncate font-mono font-semibold tabular-nums tracking-[-0.02em] ${value.length > 10 ? "text-lg" : "text-2xl"}`}>{value}</dd>
        {note && <dd className="mt-0.5 line-clamp-1 text-xs text-warm-gray-500">{note}</dd>}
      </div>)}
    </dl>
    {stats && <div className="mb-10"><JobStatsChart stats={stats} /></div>}

    <div className="flex flex-wrap items-start gap-8">
      <article className="min-w-0 flex-[999_1_520px]">
        <section className="mb-8 max-w-[680px]"><h2 className="mb-3 text-xl tracking-[-0.02em]">The brief</h2><p className={`${prose} text-base`}>{job.description}</p></section>
        <section className="mb-8 max-w-[680px]"><h2 className="mb-3 text-xl tracking-[-0.02em]">Deliverables</h2><p className={`${prose} border-y border-field-line py-3`}>{job.deliverables || "Not stated"}</p></section>
        <section className="mb-8 grid max-w-[680px] gap-6 sm:grid-cols-2">
          <div><h2 className="mb-2 text-base">Eligibility</h2><p className={prose}>{job.eligibility || "Not stated"}</p></div>
          <div><h2 className="mb-2 text-base">Usage rights</h2><p className={prose}>{job.usage_rights || "Not stated"}</p></div>
        </section>
        {job.compensation_text && <section className="mb-8 max-w-[680px]"><h2 className="mb-2 text-base">Compensation details</h2><p className={prose}>{job.compensation_text}</p></section>}
        <p className="max-w-[680px] border-t border-field-line pt-6 text-xs text-warm-gray-600">Terms provided by the brand. The employer is not independently verified. Never pay to apply for a job.</p>
        <div className="mt-2 max-w-[680px]"><ReportJob jobId={job.id} /></div>
      </article>

      <div className="flex w-full min-w-0 max-w-[360px] flex-[1_1_320px] flex-col gap-4 lg:sticky lg:top-24">
        <aside aria-label="Apply" data-analytics-job-id={job.id} className="sunset-ring rounded-[14px] shadow-warm">
          <div className="border-b border-field-line p-5">
            <h2 className="mb-1 text-base tracking-[-0.01em]">{job.email_apply_enabled ? "Quick apply" : "Apply"}</h2>
            <p className="text-sm leading-[1.5] text-warm-gray-600">{job.email_apply_enabled ? "Sends your saved profile and a short note to the brand by email." : applicationUrl ? `${job.company} takes applications on its own site.` : "This listing has no application link."}</p>
          </div>
          <div className="p-5">
            {applyButton("h-11 w-full text-[15px]") ?? <p className="text-sm text-warm-gray-700">Report it below and we’ll fix or close it.</p>}
            <SaveJobButton jobId={job.id} saved={saved} className="mt-3" />
          </div>
          <div className="flex justify-between rounded-b-[12px] border-t border-field-line bg-warm-white px-5 py-3.5 text-[13px] text-warm-gray-600">
            {job.company_slug ? <a href={companyPath(job.company_slug)} className="inline-flex min-h-8 items-center hover:text-warm-gray-900">More from {job.company}</a> : <span />}
            <a href="/jobs" className="inline-flex min-h-8 items-center hover:text-warm-gray-900">More jobs</a>
          </div>
        </aside>
        <EmailSignup source="job" variant="card" copy={NEXT_JOB_COPY} />
      </div>
    </div>
  </main>
  </RailLayout>
  {applyPanel && <dialog id="apply-dialog" data-backdrop-close="" aria-label={`Apply to ${job.title}`} className="m-auto w-[min(720px,calc(100vw-24px))] max-w-none rounded-[22px] bg-transparent p-0 text-warm-gray-900 backdrop:bg-[rgba(26,22,20,0.5)] backdrop:backdrop-blur-[2px] dark:backdrop:bg-black/65 max-sm:mb-0 max-sm:w-full">
    <div className="sunset-fill rounded-[22px] p-[2px] max-sm:rounded-b-none max-sm:pb-0"><div data-analytics-job-id={job.id} className="relative max-h-[min(90vh,860px)] overflow-y-auto rounded-[20px] bg-surface p-5 pt-12 sm:p-8 sm:pt-12 max-sm:rounded-b-none">
      <form method="dialog" className="absolute right-2.5 top-2.5"><button aria-label="Close" className="grid size-11 place-items-center rounded-full text-warm-gray-600 hover:bg-peach-100 hover:text-warm-gray-900"><X size={20} aria-hidden="true" /></button></form>
      {applyPanel}
    </div></div>
  </dialog>}
  <DialogScript /><ShowcaseScript />
  <Footer /></div>;
}
