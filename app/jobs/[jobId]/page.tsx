import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
import { boardBindings } from "@/lib/job-board/access";
import { publicJob } from "@/lib/job-board/job-page";
import { applicantCountries } from "@/lib/job-board/model";
import { PAY_LABELS, safeLink } from "@/lib/job-board/display";
import { compensationSummary } from "@/lib/job-board/presentation";
import { jobPostingData, jsonLd, remoteStatement } from "@/lib/seo/job-posting";
import { getServerSession } from "@/lib/auth/session";
import { companyPath } from "@/lib/job-board/company-path";
import { postedAgo } from "@/lib/job-board/freshness";
import { isSaved } from "@/lib/job-board/saved";
import { JobStats, JobTags, SaveJobButton } from "@/components/job-board/job-meta";
import { ReportJob } from "@/components/job-board/report-job";

// Public and indexable: anyone, signed in or not, reads the full brief here. Closed or expired jobs 404,
// which is how Google expects a job posting to be taken down.
export const dynamic = "force-dynamic";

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
  const applicationUrl = safeLink(job.application_url);
  const facts: [string, string, string][] = [
    ["Pay", compensationSummary(job.compensation_text, job.compensation_type), PAY_LABELS[job.compensation_type]],
    ["Closes", job.closing_at ? job.closing_at.slice(0, 10) : "Not stated", "end of day UTC"],
    ["Posted", postedAgo(job.published_at) || "Not stated", job.published_at ? `${job.published_at.slice(0, 10)} · reviewed by ugc.community` : "reviewed by ugc.community"],
  ];
  const sections: [string, string, string][] = [["Deliverables", job.deliverables, "bg-coral-dark"], ["Usage rights", job.usage_rights, "bg-sun"], ["Eligibility", job.eligibility, "bg-rose"], ["Compensation details", job.compensation_text, "bg-apricot"]];
  return <div className="relative overflow-hidden min-h-screen"><BackgroundBlobs /><Navbar /><main className="container relative z-[1] max-w-6xl pt-28 sm:pt-32 pb-20">
    {structured && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />}
    <a href="/jobs" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-700 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />All UGC jobs</a>
    <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
      <article className="min-w-0">
        <p className="mb-3 text-sm font-semibold text-warm-gray-800">{job.company_slug ? <a href={companyPath(job.company_slug)} className="underline-offset-4 hover:underline">{job.company}</a> : job.company}</p>
        <h1 className="mb-4 break-words text-[clamp(2.4rem,5.5vw,4rem)] leading-[1] tracking-[-0.02em]">{job.title}</h1>
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2"><JobTags job={job} /><JobStats job={job} className="text-sm text-warm-gray-600" /></div>
        <dl className="mb-7 grid grid-cols-2 gap-px overflow-hidden rounded-3xl bg-peach-200 shadow-warm sm:grid-cols-3">{facts.map(([term, value, note]) => <div key={term} className="min-w-0 bg-surface px-5 py-4"><dt className="text-xs text-warm-gray-600">{term}</dt><dd className="mt-1 line-clamp-2 break-words font-[family-name:var(--font-display)] text-2xl leading-tight text-warm-gray-900">{value}</dd><dd className="mt-0.5 text-xs text-warm-gray-600">{note}</dd></div>)}</dl>
        {countries.length > 0 && <p className="mb-6 rounded-2xl bg-peach-100/70 px-4 py-3.5 text-warm-gray-800"><span className="font-semibold">Remote.</span> {remoteStatement(countries)}</p>}
        <section className="border-t border-peach-200 py-6"><h2 className="mb-2.5 font-[family-name:var(--font-body)] text-lg font-semibold">About the job</h2><p className="whitespace-pre-line break-words leading-relaxed text-warm-gray-700">{job.description}</p></section>
        {sections.map(([title, value, dot]) => <section key={title} className="border-t border-peach-200 py-6"><h2 className="mb-2.5 flex items-center gap-2.5 font-[family-name:var(--font-body)] text-lg font-semibold"><span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />{title}</h2><p className="whitespace-pre-line break-words leading-relaxed text-warm-gray-700">{value || "Not stated"}</p></section>)}
        <p className="border-t border-peach-200 pt-6 text-xs text-warm-gray-600">Terms provided by the brand. The employer is not independently verified. Never pay to apply for a job.</p>
        <div className="mt-3"><ReportJob jobId={job.id} /></div>
      </article>
      <aside data-analytics-job-id={job.id} className="min-w-0 space-y-4 rounded-[28px] border border-peach-200 bg-surface p-7 shadow-warm lg:sticky lg:top-28">
        <h2 className="text-2xl leading-tight">Apply to {job.company}</h2>
        {job.email_apply_enabled
          ? <><p className="text-sm text-warm-gray-700">Send your quick-apply profile and a short note by email. You'll sign in first.</p><a href={`/jobs/${job.id}/apply`} className="primary-action inline-flex min-h-12 items-center rounded-full px-6 font-semibold">Quick apply by email</a></>
          : applicationUrl
            ? <><p className="text-sm text-warm-gray-700">This brand takes applications on its own site.</p><a href={applicationUrl} target="_blank" rel="noopener noreferrer nofollow" className="primary-action inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold">Apply on the brand’s site<ExternalLink size={15} aria-hidden="true" /></a></>
            : <p className="text-sm text-warm-gray-700">This listing has no application link. Report it to cody@isolated.tech.</p>}
        <div className="flex flex-wrap items-center gap-3 border-t border-peach-100 pt-4"><SaveJobButton jobId={job.id} saved={saved} />{job.company_slug && <a href={companyPath(job.company_slug)} className="text-sm font-medium text-warm-gray-700 underline underline-offset-4">More from {job.company}</a>}</div>
      </aside>
    </div>
  </main><Footer /></div>;
}
