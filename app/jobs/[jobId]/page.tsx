import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, ExternalLink } from "lucide-react";
import { Navbar, Footer } from "@/components/landing";
import { PayType, shortDate } from "@/components/job-board/pay-type";
import { boardBindings } from "@/lib/job-board/access";
import { publicJob } from "@/lib/job-board/job-page";
import { applicantCountries } from "@/lib/job-board/model";
import { APPLY_LINK_REL, applyLink, goPath } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { jobPostingData, jsonLd, remoteStatement } from "@/lib/seo/job-posting";
import { EmailSignup } from "@/components/email/email-signup";

import { getServerSession } from "@/lib/auth/session";
import { companyPath } from "@/lib/job-board/company-path";
import { isSaved } from "@/lib/job-board/saved";
import { JobStats, JobTags, SaveJobButton } from "@/components/job-board/job-meta";
import { ReportJob } from "@/components/job-board/report-job";
import { CompanyLogo } from "@/components/job-board/company-logo";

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
  const session = await getServerSession().catch(() => null);
  const saved = session ? await isSaved((await boardBindings()).JOB_BOARD, session.user.id, job.id).catch(() => false) : false;
  const countries = applicantCountries(job.applicant_countries);
  const structured = jobPostingData(job);
  const applicationUrl = applyLink(job.application_url, job.id) ? goPath(job.id) : null;
  const reviewed = shortDate(job.verified_at || job.published_at);
  const facts: [string, string][] = [
    ["Pay", compensationSummary(job.compensation_text, job.compensation_type)],
    ["Closes", shortDate(job.closing_at) || "Not stated"],
    ["Posted", shortDate(job.published_at) || "Not stated"],
  ];
  const applyAction = job.email_apply_enabled
    ? <a href={`/jobs/${job.id}/apply`} className="primary-action flex h-11 w-full items-center justify-center rounded-[6px] text-[15px] font-semibold">Apply to This Job</a>
    : applicationUrl
      ? <a href={applicationUrl} target="_blank" rel={APPLY_LINK_REL} className="primary-action flex h-11 w-full items-center justify-center gap-2 rounded-[6px] text-[15px] font-semibold">Apply on Their Site<ExternalLink size={15} aria-hidden="true" /></a>
      : null;
  const prose = "whitespace-pre-line break-words text-[15px] leading-[1.6] text-warm-gray-700";
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 sunset-fill md:mt-16" />
  <main className="mx-auto max-w-[1200px] px-4 pb-[88px] pt-8 sm:px-6">
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />}
    <nav aria-label="Breadcrumb" className="mb-6 flex min-w-0 gap-2 text-[13px] text-warm-gray-600"><a href="/jobs" className="hover:text-warm-gray-900">Jobs</a><span aria-hidden="true">/</span><span className="truncate text-warm-gray-900">{job.title}</span></nav>
    <div className="flex flex-wrap items-start gap-8">
      <article className="min-w-0 flex-[999_1_560px]">
        <div className="mb-4 flex flex-wrap gap-2">
          <PayType type={job.compensation_type} />
          {reviewed && <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-field-line bg-surface px-2 text-xs font-medium text-warm-gray-700"><Check size={12} strokeWidth={2.5} aria-hidden="true" />Reviewed {reviewed}</span>}
        </div>
        <div className="mb-3 flex min-w-0 items-center gap-3">
          <CompanyLogo company={job.company} file={job.company_logo} size={48} eager />
          <p className="min-w-0 text-base text-warm-gray-600 [overflow-wrap:anywhere]">{job.company_slug ? <a href={companyPath(job.company_slug)} className="underline-offset-4 hover:text-warm-gray-900 hover:underline">{job.company}</a> : job.company}{countries.length > 0 && <> · Remote, {remoteStatement(countries).replace(/\.$/, "")}</>}</p>
        </div>
        <h1 className="mb-4 break-words text-[clamp(2rem,4.5vw,2.5rem)] leading-[1.1] tracking-[-0.04em]">{job.title}</h1>

        <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2"><JobTags job={job} /><JobStats job={job} className="text-[13px] text-warm-gray-600" /></div>

        <dl className="mb-10 grid grid-cols-1 overflow-hidden rounded-[12px] border border-field-line bg-surface sm:grid-cols-3">
          {facts.map(([term, value], index) => <div key={term} className={`min-w-0 px-[18px] py-4 ${index ? "border-field-line max-sm:border-t sm:border-l" : ""}`}><dt className="mb-1 text-xs text-warm-gray-600">{term}</dt><dd className="line-clamp-2 break-words font-mono text-lg font-medium">{value}</dd></div>)}
        </dl>
        {applyAction && <div className="-mt-6 mb-10 flex flex-col gap-4 min-[980px]:hidden">{applyAction}<EmailSignup source="job" variant="card" instance="mobile" copy={NEXT_JOB_COPY} /></div>}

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

      <div className="flex w-full min-w-0 max-w-[380px] flex-[1_1_340px] flex-col gap-4 lg:sticky lg:top-24">
      <aside aria-label="Apply" data-analytics-job-id={job.id} className="sunset-ring rounded-[14px] shadow-warm">
        <div className="border-b border-field-line p-5">
          <h2 className="mb-1 text-base tracking-[-0.01em]">{job.email_apply_enabled ? "Quick apply" : "Apply"}</h2>
          <p className="text-sm leading-[1.5] text-warm-gray-600">{job.email_apply_enabled ? "Sends your saved profile and a short note to the brand by email. You’ll sign in first." : applicationUrl ? `${job.company} takes applications on its own site.` : "This listing has no application link."}</p>
        </div>
        <div className="p-5">
          {applyAction ?? <p className="text-sm text-warm-gray-700">Report it below and we’ll fix or close it.</p>}
          <SaveJobButton jobId={job.id} saved={saved} className="mt-3" />
        </div>
        <div className="flex justify-between rounded-b-[12px] border-t border-field-line bg-warm-white px-5 py-3.5 text-[13px] text-warm-gray-600">
          {job.company_slug ? <a href={companyPath(job.company_slug)} className="inline-flex min-h-8 items-center hover:text-warm-gray-900">More from {job.company}</a> : <span />}
          <a href="/jobs" className="inline-flex min-h-8 items-center hover:text-warm-gray-900">More jobs</a>
        </div>
      </aside>
      {/* On narrow screens the card already sits under the Apply button above the brief. */}
      <div className={applyAction ? "max-[979px]:hidden" : undefined}><EmailSignup source="job" variant="card" copy={NEXT_JOB_COPY} /></div>
      </div>
    </div>
  </main><Footer /></div>;
}
