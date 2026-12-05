import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Navbar, BackgroundBlobs, Footer } from "@/components/landing";
import { JobTable } from "@/components/job-board/job-table";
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
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><Navbar />
    <main className="container relative z-[1] max-w-6xl pb-20 pt-28 sm:pt-36">
      <a href="/jobs" className="text-sm text-warm-gray-600 underline-offset-4 hover:underline">All UGC jobs</a>
      <h1 className="mb-3 mt-4 break-words text-[clamp(2.5rem,6vw,4.25rem)] leading-[1] tracking-[-0.02em]">{company.name}</h1>
      <p className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-warm-gray-600">
        <span>{company.totalPublished} listing{company.totalPublished === 1 ? "" : "s"} on ugc.community since {month(company.firstPublishedAt)}</span>
        {website && <a href={website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium text-warm-gray-800 underline underline-offset-4">{new URL(website).hostname.replace(/^www\./, "")}<ExternalLink size={14} aria-hidden="true" /></a>}
      </p>
      <section aria-labelledby="open-jobs" className="mb-10 overflow-hidden rounded-[28px] border border-peach-200 bg-surface shadow-warm">
        <h2 id="open-jobs" className="px-6 py-4 font-[family-name:var(--font-body)] text-lg font-semibold">Open jobs</h2>
        {company.open.length ? <JobTable jobs={company.open} /> : <p className="border-t border-peach-100 px-6 py-8 text-sm text-warm-gray-600">{company.name} has no open jobs right now. <a href="/jobs" className="font-medium text-rose-deep underline underline-offset-4">Browse other UGC jobs</a></p>}
      </section>
      {company.past.length > 0 && <section aria-labelledby="past-jobs">
        <h2 id="past-jobs" className="mb-3 font-[family-name:var(--font-body)] text-lg font-semibold">Past listings</h2>
        <ul className="divide-y divide-peach-100 rounded-2xl border border-peach-200 bg-surface">{company.past.map((job, index) => <li key={`${job.title}-${index}`} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span className="break-words text-warm-gray-800">{job.title}</span><span className="text-warm-gray-600">{month(job.published_at)}</span></li>)}</ul>
      </section>}
      <p className="mt-8 text-xs text-warm-gray-600">Listings are reviewed before publication. The employer is not independently verified.</p>
    </main><Footer /></div>;
}
