/* eslint-disable @next/next/no-head-element -- This is a standalone Worker HTML document, not a Next page. */
import { JobsHeading } from "@/components/job-board/jobs-heading";
import { renderToStaticMarkup } from "react-dom/server";
import { NavbarView } from "@/components/landing/navbar-view";
import { FAQ } from "@/components/landing/faq";
import { AudienceCards } from "@/components/landing/audience-cards";
import { Footer } from "@/components/landing/footer";
import { BackgroundBlobs } from "@/components/landing/background-blobs";
import { JobFeedView } from "@/components/job-board/feed-view";
import { PublicConsent } from "@/components/public/consent";
import { publicFeed, feedFilters, hasSessionCookie, showcaseData, unfiltered } from "./feed";
import { HomeShowcase } from "@/components/showcase/home";
import { RailLayout } from "@/components/showcase/rail";
import { EmailModal } from "@/components/showcase/email-modal";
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
 // The v3 homepage shows the showcase; an old filtered link (/?pay=cash) still gets the feed it asked for.
 const showcase = home && unfiltered(filters);
 const locked = !home && !hasSessionCookie(request);
 let data: Awaited<ReturnType<typeof publicFeed>> | null = null, shown: Awaited<ReturnType<typeof showcaseData>> | null = null;
 try { [data, shown] = await Promise.all([showcase ? null : publicFeed(env.JOB_BOARD, filters), showcaseData(env.JOB_BOARD, showcase)]); } catch { /* Show unavailable view; never cache it. */ }
 if (shown && (data || showcase)) { const state = publicRenderState(env); if (state) { state.ready = true; state.validUntil = Math.min(data?.validUntil ?? Infinity, shown.validUntil); } }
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
 </head><body><div className="relative overflow-hidden"><BackgroundBlobs/><NavbarView account={<a id="public-account" href="/sign-in" className="inline-flex min-h-11 items-center justify-center rounded-[6px] px-2.5 text-sm text-warm-gray-600">Log In</a>}/><main>
 <RailLayout pool={shown?.pool || null}>
 {showcase ? <HomeShowcase data={shown?.home || null}/> : <>{!home && <JobsHeading underNav={false}/>}<div data-email-modal-trigger=""><JobFeedView filters={filters} result={data?.result || null} counts={data?.counts || null} basePath={path} locked={locked}/></div></>}
 {home && <><AudienceCards/><FAQ/></>}</RailLayout></main><Footer/></div><EmailModal/><PublicConsent/><script type="module" async src={assets.script}/><script type="module" async src={CLOUDFLARE_BEACON_SRC} data-cf-beacon={CLOUDFLARE_BEACON_CONFIG}/></body></html>);
 return new Response("<!doctype html>"+html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Vary": "Accept, Cookie, RSC", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "frame-ancestors *", "X-XSS-Protection": "1; mode=block", "Referrer-Policy": "strict-origin-when-cross-origin" } });
}
