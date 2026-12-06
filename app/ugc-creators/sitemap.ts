import type { MetadataRoute } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { listPublicCreators } from "@/lib/job-board/profiles";

// Served at /ugc-creators/sitemap.xml and listed in robots.txt: opted-in creators only, read on each request
// so a profile drops out as soon as its creator opts out.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const creators = await listPublicCreators((await boardBindings()).JOB_BOARD);
  if (!creators.length) return [];
  return [
    { url: "https://ugc.community/ugc-creators", lastModified: new Date(creators[0].updatedAt), changeFrequency: "daily", priority: 0.7 },
    ...creators.map(({ slug, updatedAt }) => ({ url: `https://ugc.community/ugc-creators/${slug}`, lastModified: new Date(updatedAt), changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
