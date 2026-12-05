/* eslint-disable @next/next/no-head-element -- This is a standalone Worker HTML document, not a Next page. */
import { JobsHeading } from "@/components/job-board/jobs-heading";
import { renderToStaticMarkup } from "react-dom/server";
import { NavbarView } from "@/components/landing/navbar-view";
import { Hero } from "@/components/landing/hero";
import { FAQ } from "@/components/landing/faq";
import { AudienceCards } from "@/components/landing/audience-cards";
import { Footer } from "@/components/landing/footer";
import { BackgroundBlobs } from "@/components/landing/background-blobs";
import { JobFeedView } from "@/components/job-board/feed-view";
import { PublicConsent } from "@/components/public/consent";
import { publicFeed, feedFilters } from "./feed";
import { structuredData } from "./metadata";
import { THEME_SCRIPT } from "../theme";
import { EXPERIMENT_SCRIPT } from "../experiments/design";
import { publicRenderState } from "../performance/public-page-cache";
import { CLOUDFLARE_BEACON_CONFIG, CLOUDFLARE_BEACON_SRC } from "../analytics/cloudflare";
import { listingRobotsContent } from "../seo/listing-robots";
export interface PublicAssets { css: string; fonts: string[]; htmlClass: string; script: string }
export async function publicDocument(request: Request, env: Pick<CloudflareEnv, "JOB_BOARD">, assets: PublicAssets) {
 const url = new URL(request.url), home = url.pathname === "/", path = home ? "/" : "/jobs";
 const filters = feedFilters(Object.fromEntries(url.searchParams)), robots = listingRobotsContent(url.searchParams);
 let data: Awaited<ReturnType<typeof publicFeed>> | null = null;
 try { data = await publicFeed(env.JOB_BOARD, filters); } catch { /* Show unavailable view; never cache it. */ }
 if (data) { const state = publicRenderState(env); if (state) { state.ready = true; state.validUntil = data.validUntil; } }
 const title = home ? "ugc.community — UGC Job Board & Creator Opportunities" : "UGC Jobs — ugc.community";
 // The Next pages carry the same descriptions; keep them in step with app/layout.tsx and app/jobs/page.tsx.
 const description = home ? "Find reviewed UGC jobs posted by brands, with pay, deliverables and usage rights up front. Free for creators." : "Find reviewed UGC jobs posted by brands. Search roles by keyword and compensation, with the full terms up front.";
 const html = renderToStaticMarkup(<html lang="en" className={assets.htmlClass}><head>
 <meta charSet="utf-8"/><script dangerouslySetInnerHTML={{__html: THEME_SCRIPT}}/><script dangerouslySetInnerHTML={{__html: EXPERIMENT_SCRIPT}}/><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
 <title>{title}</title><meta name="description" content={description}/><meta name="is-agentic-site-type" content="app"/>{robots && <meta name="robots" content={robots}/>}
 <link rel="canonical" href={`https://ugc.community${path}`}/><link rel="icon" href="/favicon.ico"/><link rel="alternate" type="application/rss+xml" title="UGC jobs — ugc.community" href="https://ugc.community/jobs.rss"/>
 <meta property="og:title" content={title}/><meta property="og:description" content={description}/><meta property="og:url" content={`https://ugc.community${path}`}/><meta property="og:type" content="website"/><meta property="og:image" content="https://ugc.community/social-preview.png?v=brand-icon"/><meta name="twitter:card" content="summary_large_image"/>
 {assets.fonts.map((font: string) => <link key={font} rel="preload" href={font} as="font" type="font/woff2" crossOrigin="anonymous"/>)}
 <style dangerouslySetInnerHTML={{__html: assets.css}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(structuredData)}}/>
 </head><body><div className="relative overflow-hidden"><BackgroundBlobs/><NavbarView account={<a id="public-account" href="/sign-in" className="inline-flex min-h-11 items-center justify-center rounded-full px-2 py-2 text-sm font-medium text-warm-gray-700 sm:px-3">Login</a>}/><main>
 {home ? <Hero/> : <JobsHeading/>}
 <JobFeedView filters={filters} result={data?.result || null} counts={data?.counts || null} basePath={path}/>{home && <><AudienceCards/><FAQ/></>}</main><Footer/></div><PublicConsent/><script type="module" async src={assets.script}/><script type="module" src={CLOUDFLARE_BEACON_SRC} data-cf-beacon={CLOUDFLARE_BEACON_CONFIG}/></body></html>);
 return new Response("<!doctype html>"+html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Vary": "Accept, Cookie, RSC", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "frame-ancestors *", "X-XSS-Protection": "1; mode=block", "Referrer-Policy": "strict-origin-when-cross-origin" } });
}
