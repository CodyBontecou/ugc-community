import type { MetadataRoute } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { sitemapJobs } from "@/lib/job-board/job-page";
import { sitemapCompanies } from "@/lib/job-board/companies";
import { boardFilterCounts } from "@/lib/job-board/search";
import { TAGS, tagPath } from "@/lib/job-board/tags";

// Served at /jobs/sitemap.xml and listed in robots.txt next to /sitemap.xml. It reads the database on each
// request so a job appears once it is published and drops out once it closes or expires. Tag and company pages
// are listed only while they have an open job (empty ones are noindex).
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const db = (await boardBindings()).JOB_BOARD;
  const [jobs, companies, counts] = await Promise.all([sitemapJobs(db), sitemapCompanies(db), boardFilterCounts(db)]);
  return [
    ...jobs.map(job => ({ url: `https://ugc.community/jobs/${job.id}`, lastModified: new Date(job.updated_at), changeFrequency: "daily" as const, priority: 0.8 })),
    ...TAGS.filter(tag => (counts.tags[tag] || 0) > 0).map(tag => ({ url: `https://ugc.community${tagPath(tag)}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...companies.map(company => ({ url: `https://ugc.community/companies/${company.slug}`, lastModified: new Date(company.updated), changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
