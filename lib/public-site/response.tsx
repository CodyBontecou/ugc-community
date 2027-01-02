/* eslint-disable @next/next/no-head-element -- This is a standalone Worker HTML document, not a Next page. */
import { renderToStaticMarkup } from "react-dom/server";
import { JobFeedView } from "@/components/job-board/feed-view";
import { PublicConsent } from "@/components/public/consent";
import { publicFeed, feedFilters, hasSessionCookie, showcaseData, unfiltered } from "./feed";
import { topOptions } from "../job-board/showcase";
import { HomeBar, HomeShowcase } from "@/components/showcase/home";
import { Shell } from "@/components/showcase/shell";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { EmailModal } from "@/components/showcase/email-modal";
import { structuredData } from "./metadata";
import { THEME_SCRIPT } from "../theme";
import { HOME_VIEW_SCRIPT } from "../home-view";
import { EXPERIMENT_SCRIPT } from "../experiments/experiment";
import { publicRenderState } from "../performance/public-page-cache";
import { CLOUDFLARE_BEACON_CONFIG, CLOUDFLARE_BEACON_SRC } from "../analytics/cloudflare";
import { listingRobotsContent } from "../seo/listing-robots";
import type { ReactNode } from "react";
import { publicJob } from "../job-board/job-page";
import { jobStats, moreJobs } from "../job-board/showcase";
import { JobPageView, SignedOutApply, jobPageMeta } from "@/components/job-board/job-page-view";
export interface PublicAssets { css: string; fonts: string[]; htmlClass: string; script: string }
export async function publicDocument(request: Request, env: Pick<CloudflareEnv, "JOB_BOARD">, assets: PublicAssets) {
 const url = new URL(request.url), home = url.pathname === "/", path = home ? "/" : "/jobs";
 const filters = feedFilters(Object.fromEntries(url.searchParams)), robots = listingRobotsContent(url.searchParams);
 // The homepage shows the feed-first showcase; an old filtered link (/?pay=cash) still gets the feed it asked for.
 const locked = !hasSessionCookie(request);
 if (locked) filters.page = 1;
 const showcase = home && unfiltered(filters), top = topOptions(Object.fromEntries(url.searchParams));
 let data: Awaited<ReturnType<typeof publicFeed>> | null = null, shown: Awaited<ReturnType<typeof showcaseData>> | null = null;
 try { [data, shown] = await Promise.all([showcase ? null : publicFeed(env.JOB_BOARD, filters), showcase ? showcaseData(env.JOB_BOARD, true, top, locked) : null]); } catch { /* Show unavailable view; never cache it. */ }
 if (showcase ? shown : data) { const state = publicRenderState(env); if (state) { state.ready = true; state.validUntil = Math.min(data?.validUntil ?? Infinity, shown?.validUntil ?? Infinity); } }
 const title = home ? "ugc.community — UGC Job Board & Creator Opportunities" : "UGC Jobs — ugc.community";
 // The Next pages carry the same descriptions; keep them in step with app/layout.tsx and app/jobs/page.tsx.
 const description = home ? "Find reviewed UGC jobs posted by brands, with pay, deliverables and usage rights up front. Free for creators." : "Find reviewed UGC jobs posted by brands. Search roles by keyword and compensation, with the full terms up front.";
 const html = renderToStaticMarkup(<html lang="en" className={assets.htmlClass}><head>
 <PublicHead title={title} description={description} canonical={path} robots={robots} assets={assets}>
 <link rel="alternate" type="application/rss+xml" title="UGC jobs — ugc.community" href="https://ugc.community/jobs.rss"/>
 </PublicHead>
 </head><body><Shell session={hasSessionCookie(request)} sub={showcase ? <HomeBar data={shown?.home || null} creators={shown?.creators || null}/> : undefined}>
 {showcase ? <HomeShowcase data={shown?.home || null} creators={shown?.creators || null} locked={locked}/> : home ? <><JobFeedView filters={filters} result={data?.result || null} counts={data?.counts || null} basePath="/" locked={locked} browse/><div className="mx-auto max-w-5xl px-4"><ShellFooter/></div></>
  : <><JobFeedView filters={filters} result={data?.result || null} counts={data?.counts || null} basePath={path} locked={locked} browse/><div className="mx-auto max-w-5xl px-4"><ShellFooter/></div></>}
 </Shell>{!showcase && <EmailModal/>}<PublicConsent/><script type="module" async src={assets.script}/><script type="module" async src={CLOUDFLARE_BEACON_SRC} data-cf-beacon={CLOUDFLARE_BEACON_CONFIG}/></body></html>);
 return htmlResponse(html);
}

export const htmlResponse = (html: string) => new Response("<!doctype html>"+html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store", "Vary": "Accept, Cookie, RSC", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "frame-ancestors *", "X-XSS-Protection": "1; mode=block", "Referrer-Policy": "strict-origin-when-cross-origin" } });

/** The head every Worker page shares: theme and experiment scripts before paint, metadata, fonts, CSS. */
export function PublicHead({ title, description, canonical, robots, assets, children, ogType = "website" }: { title: string; description: string; canonical: string; robots?: string | null; assets: PublicAssets; children?: ReactNode; ogType?: string }) {
 return <>
 <meta charSet="utf-8"/><script dangerouslySetInnerHTML={{__html: THEME_SCRIPT}}/><script dangerouslySetInnerHTML={{__html: EXPERIMENT_SCRIPT}}/><script dangerouslySetInnerHTML={{__html: HOME_VIEW_SCRIPT}}/><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
 <title>{title}</title><meta name="description" content={description}/><meta name="is-agentic-site-type" content="app"/>{robots && <meta name="robots" content={robots}/>}
 <link rel="canonical" href={`https://ugc.community${canonical}`}/><link rel="icon" href="/favicon.ico"/>{children}
 <meta property="og:title" content={title}/><meta property="og:description" content={description}/><meta property="og:url" content={`https://ugc.community${canonical}`}/><meta property="og:type" content={ogType}/><meta property="og:image" content="https://ugc.community/social-preview.png?v=brand-icon"/><meta name="twitter:card" content="summary_large_image"/>
 {assets.fonts.map((font: string) => <link key={font} rel="preload" href={font} as="font" type="font/woff2" crossOrigin="anonymous"/>)}
 <style dangerouslySetInnerHTML={{__html: assets.css}}/><script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(structuredData)}}/>
 </>;
}

/**
 * A job page for a signed-out visitor (publicJobId), the same markup as the Next page (JobPageView) without loading
 * Next: most visitors land here from an AI answer, and a fresh Next isolate cost them 0.6-1 s. Expired jobs render
 * here too, marked closed (publicJob). Returns null when the job was never public or the database fails, so the caller hands the request to Next (its 404 and error pages).
 */
export async function publicJobDocument(env: Pick<CloudflareEnv, "JOB_BOARD">, assets: PublicAssets, jobId: string): Promise<Response | null> {
 const db = env.JOB_BOARD, now = new Date().toISOString();
 const job = await publicJob(db, jobId, now).catch(() => null);
 if (!job) return null;
 const [stats, more] = await Promise.all([
  job.closed ? null : jobStats(db, job).catch(() => null),
  moreJobs(db, job.id, job.closed ? 6 : 3, now).catch(() => []),
 ]);
 const { title, description, canonical, robots } = jobPageMeta(job);
 const html = renderToStaticMarkup(<html lang="en" className={assets.htmlClass}><head>
 <PublicHead title={title} description={description} canonical={canonical} robots={robots} assets={assets}/>
 </head><body>
 <JobPageView session={false} job={job} saved={false} stats={stats} more={more} applyPanel={job.email_apply_enabled && !job.closed ? <SignedOutApply job={job}/> : null} now={now}/>
 <PublicConsent/><script type="module" async src={assets.script}/><script type="module" async src={CLOUDFLARE_BEACON_SRC} data-cf-beacon={CLOUDFLARE_BEACON_CONFIG}/></body></html>);
 return htmlResponse(html);
}

