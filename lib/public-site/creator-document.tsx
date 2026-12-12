/* eslint-disable @next/next/no-head-element -- This is a standalone Worker HTML document, not a Next page. */
import { renderToStaticMarkup } from "react-dom/server";
import { PublicConsent } from "@/components/public/consent";
import { Shell } from "@/components/showcase/shell";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { CreatorPublicPageView, creatorPageMeta } from "@/components/job-board/creator-public-page";
import { CLOUDFLARE_BEACON_CONFIG, CLOUDFLARE_BEACON_SRC } from "../analytics/cloudflare";
import { publicCreatorPage } from "./creator-page";
import { PublicHead, htmlResponse, type PublicAssets } from "./response";

// Its own module so only the public Worker bundles it. The app Worker (cloudflare-worker.ts) leaves profiles to Next:
// production traffic reaches it only through the public Worker, and with this page its entry came within 1.3 KB of
// the 2 MiB startup guard (scripts/build-lazy-next-worker.mjs).
/**
 * A creator profile for a signed-out visitor (publicCreatorSlug), the same markup as the Next page without loading
 * Next: a fresh Next isolate cost profile visitors 1-2 s (field p50 TTFB 1.6 s, 2026-12-12). Returns null when the
 * creator isn't public, their page needs Next (lib/public-site/creator-page.ts) or the database fails, so the caller
 * hands the request to Next.
 */
export async function publicCreatorDocument(env: Pick<CloudflareEnv, "JOB_BOARD">, assets: PublicAssets, slug: string): Promise<Response | null> {
 const page = await publicCreatorPage(env.JOB_BOARD, slug).catch(error => { console.error("Public creator page unavailable", error); return null; });
 if (!page) return null;
 const { title, description, canonical } = creatorPageMeta(page.creator);
 const html = renderToStaticMarkup(<html lang="en" className={assets.htmlClass}><head>
 <PublicHead title={title} description={description} canonical={canonical} assets={assets} ogType="profile"/>
 </head><body><Shell session={false}>
 <div className="mx-auto max-w-5xl @container px-4 pb-8 pt-6"><CreatorPublicPageView {...page}/><ShellFooter/></div>
 </Shell><PublicConsent/><script type="module" async src={assets.script}/><script type="module" async src={CLOUDFLARE_BEACON_SRC} data-cf-beacon={CLOUDFLARE_BEACON_CONFIG}/></body></html>);
 return htmlResponse(html);
}
