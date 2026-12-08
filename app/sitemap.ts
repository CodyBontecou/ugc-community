import type { MetadataRoute } from "next";
import { getAllTutorials } from "@/lib/tutorials";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = "https://ugc.community";

  // Only public, indexable pages that answer 200. Login-gated routes such as
  // /post-job redirect anonymous crawlers and must stay out of the sitemap.
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/jobs`, lastModified: new Date(), changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/ugc-jobs`, lastModified: new Date(), changeFrequency: "daily", priority: 0.7 },
    {
      url: `${baseUrl}/`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${baseUrl}/tutorials`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.4,
    },
    { url: `${baseUrl}/about`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/advertise`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
    { url: `${baseUrl}/changelog`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.4 },
    { url: `${baseUrl}/contact`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/docs/deprecation`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
    { url: `${baseUrl}/docs`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${baseUrl}/guide`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
  ];

  return [...staticPages, ...getAllTutorials().map(tutorial => ({
    url: `${baseUrl}/tutorials/${tutorial.slug}`,
    ...(tutorial.updatedAt || tutorial.publishedAt ? { lastModified: new Date(`${tutorial.updatedAt || tutorial.publishedAt}T12:00:00Z`) } : {}),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }))];
}
