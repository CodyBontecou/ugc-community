import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { RailPage } from "@/components/showcase/page-shell";
import { JobTable } from "@/components/job-board/job-table";
import { CompanyLogo } from "@/components/job-board/company-logo";
import { boardBindings } from "@/lib/job-board/bindings";
import { companyPage, companyPath } from "@/lib/job-board/companies";
import { safeLink } from "@/lib/job-board/display";

export const dynamic = "force-dynamic";
const load = cache(async (slug: string) => companyPage((await boardBindings()).JOB_BOARD, slug));
const month = (value: string | null) => value ? new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value)) : "";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const company = await load((await params).slug);
  if (!company) return { title: "Company not found — ugc.community", robots: { index: false } };
  const title = `${company.name} UGC jobs${company.open.length ? ` (${company.open.length} open)` : ""} — ugc.community`;
  const description = `UGC creator jobs from ${company.name}: ${company.totalPublished} listing${company.totalPublished === 1 ? "" : "s"} on ugc.community since ${month(company.firstPublishedAt)}, with the pay and terms up front.`;
  // A company with nothing open would be a thin page: keep it out of the index until it posts again.
  return { title, description, alternates: { canonical: companyPath(company.slug) }, robots: company.open.length ? undefined : { index: false, follow: true } };
}

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const company = await load((await params).slug);
  if (!company) notFound();
  const website = company.website ? safeLink(company.website) : null;
  return <RailPage>
    <main className="pt-2">
      <a href="/jobs" className="inline-flex min-h-11 items-center text-sm text-warm-gray-600 underline-offset-4 hover:underline">All UGC jobs</a>
      <div className="mb-2 mt-2 flex min-w-0 items-center gap-4">
        <CompanyLogo company={company.name} file={company.logo} size={64} eager />
        <h1 className="min-w-0 break-words text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em]">{company.name}</h1>
      </div>
      <p className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-warm-gray-600">
        <span>{company.totalPublished} listing{company.totalPublished === 1 ? "" : "s"} on ugc.community since {month(company.firstPublishedAt)}</span>
        {website && <a href={website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium text-warm-gray-800 underline underline-offset-4">{new URL(website).hostname.replace(/^www\./, "")}<ExternalLink size={14} aria-hidden="true" /></a>}
      </p>
      <section aria-labelledby="open-jobs" className="mb-10 overflow-hidden rounded-[12px] border border-field-line bg-surface">
        <h2 id="open-jobs" className="px-5 py-4 text-[16px] font-bold">Open jobs</h2>
        {company.open.length ? <JobTable jobs={company.open} /> : <p className="border-t border-field-line px-5 py-8 text-sm text-warm-gray-600">{company.name} has no open jobs right now. <a href="/jobs" className="font-medium text-warm-gray-900 underline underline-offset-4">Browse other UGC jobs</a></p>}
      </section>
      {company.past.length > 0 && <section aria-labelledby="past-jobs">
        <h2 id="past-jobs" className="mb-3 text-[16px] font-bold">Past listings</h2>
        <ul className="divide-y divide-field-line rounded-[12px] border border-field-line bg-surface">{company.past.map((job, index) => <li key={`${job.title}-${index}`} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span className="break-words text-warm-gray-800">{job.title}</span><span className="font-mono text-xs text-warm-gray-600">{month(job.published_at)}</span></li>)}</ul>
      </section>}
      <p className="mt-8 text-xs text-warm-gray-600">Listings are reviewed before publication. The employer is not independently verified.</p>
    </main></RailPage>;
}
