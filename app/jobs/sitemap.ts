import type { MetadataRoute } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { sitemapJobs } from "@/lib/job-board/job-page";

// Served at /jobs/sitemap.xml and listed in robots.txt next to /sitemap.xml. It reads the database on each
// request so a job appears once it is published and drops out once it closes or expires.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const jobs = await sitemapJobs((await boardBindings()).JOB_BOARD);
  return jobs.map(job => ({ url: `https://ugc.community/jobs/${job.id}`, lastModified: new Date(job.updated_at), changeFrequency: "daily", priority: 0.8 }));
}
