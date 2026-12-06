import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "Googlebot",
        allow: ["/", "/api/v1/"],
        disallow: ["/api/", "/dashboard/", "/admin/", "/go/"],
      },
      {
        userAgent: "OAI-SearchBot",
        allow: ["/", "/api/v1/"],
        disallow: ["/api/", "/dashboard/", "/admin/", "/go/"],
      },
      {
        userAgent: "PerplexityBot",
        allow: ["/", "/api/v1/"],
        disallow: ["/api/", "/dashboard/", "/admin/", "/go/"],
      },
      {
        userAgent: "Claude-SearchBot",
        allow: ["/", "/api/v1/"],
        disallow: ["/api/", "/dashboard/", "/admin/", "/go/"],
      },
      {
        userAgent: "*",
        allow: ["/", "/api/v1/"],
        disallow: ["/api/", "/dashboard/", "/admin/", "/go/"],
      },
      // Training crawlers remain separate from search and user-directed retrieval.
      {
        userAgent: "GPTBot",
        disallow: "/",
      },
      // Block Anthropic crawlers
      {
        userAgent: "anthropic-ai",
        disallow: "/",
      },
      {
        userAgent: "Claude-Web",
        disallow: "/",
      },
      {
        userAgent: "ClaudeBot",
        disallow: "/",
      },
      // Block Common Crawl (used for AI training)
      {
        userAgent: "CCBot",
        disallow: "/",
      },
      // Block Google AI crawlers
      {
        userAgent: "Google-Extended",
        disallow: "/",
      },
      // Block Cohere AI
      {
        userAgent: "cohere-ai",
        disallow: "/",
      },
      // Block Facebook/Meta AI
      {
        userAgent: "FacebookBot",
        disallow: "/",
      },
      // Block Bytedance/TikTok AI
      {
        userAgent: "Bytespider",
        disallow: "/",
      },
      // Block other known AI scrapers
      {
        userAgent: "YouBot",
        disallow: "/",
      },
      {
        userAgent: "Applebot-Extended",
        disallow: "/",
      },
      {
        userAgent: "Omgilibot",
        disallow: "/",
      },
      {
        userAgent: "Diffbot",
        disallow: "/",
      },
      // Block aggressive scrapers
      {
        userAgent: "SemrushBot",
        disallow: "/",
      },
      {
        userAgent: "AhrefsBot",
        disallow: "/",
      },
    ],
    sitemap: ["https://ugc.community/sitemap.xml", "https://ugc.community/jobs/sitemap.xml", "https://ugc.community/ugc-creators/sitemap.xml"],
  };
}
