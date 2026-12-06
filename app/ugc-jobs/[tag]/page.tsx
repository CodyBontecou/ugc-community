import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Navbar, Footer } from "@/components/landing";
import { JobFeedView } from "@/components/job-board/feed-view";
import { boardBindings, markPublicFeedReady } from "@/lib/job-board/bindings";
import { NICHES, PLATFORM_TAGS, TAG_INFO, isTag, tagPath, type Tag } from "@/lib/job-board/tags";
import { feedFilters, publicFeed } from "@/lib/public-site/feed";
import { isListingVariant } from "@/lib/seo/listing-robots";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ tag: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// Metadata and the page share one read per request.
const loadQuery = cache(async (tag: Tag, query: string) => {
  const filters = feedFilters(JSON.parse(query), tag);
  try {
    const data = await publicFeed((await boardBindings()).JOB_BOARD, filters);
    await markPublicFeedReady(data.validUntil);
    return { filters, data };
  } catch { return { filters, data: null }; }
});
const load = (tag: Tag, params: Record<string, string | string[] | undefined>) => loadQuery(tag, JSON.stringify(params));

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { tag } = await params;
  if (!isTag(tag)) return { title: "Not found — ugc.community", robots: { index: false } };
  const info = TAG_INFO[tag], query = await searchParams;
  const { data } = await load(tag, query);
  const total = data?.result.total ?? 0;
  const title = `${info.heading}${total ? ` (${total} open)` : ""} — ugc.community`;
  return {
    title, description: info.intro,
    alternates: { canonical: tagPath(tag), types: { "application/rss+xml": `/jobs.rss?tag=${tag}` } },
    openGraph: { title, description: info.intro, url: `https://ugc.community${tagPath(tag)}`, type: "website" },
    // An empty tag page is a soft 404, and filtered variants repeat the page: keep both out of the index.
    robots: !total || isListingVariant(query) ? { index: false, follow: true } : undefined,
  };
}

export default async function TagPage({ params, searchParams }: Props) {
  const { tag } = await params;
  if (!isTag(tag)) notFound();
  const info = TAG_INFO[tag];
  const { filters, data } = await load(tag, await searchParams);
  const related = (info.group === "platform" ? NICHES : PLATFORM_TAGS).filter(other => (data?.counts.tags[other] || 0) > 0);
  return (
    <div className="relative min-h-screen overflow-hidden bg-warm-white">
      <Navbar />
      <main>
        {/* The same header band as /jobs. */}
        <div className="relative z-[1] border-b border-field-line bg-cream pt-14 md:pt-16">
        <div aria-hidden="true" className="h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)]" />
        <div className="mx-auto max-w-[1200px] px-4 pb-8 pt-8 sm:px-6 sm:pt-12">
          <nav aria-label="Breadcrumb" className="mb-4 text-sm text-warm-gray-600"><a href="/jobs" className="underline-offset-4 hover:underline">UGC jobs</a> <span aria-hidden="true">/</span> <a href="/ugc-jobs" className="underline-offset-4 hover:underline">Browse by category</a></nav>
          <h1 className="mb-2 text-[clamp(2.25rem,5vw,3rem)] leading-[1.05] tracking-[-0.045em]">{info.heading}</h1>
          <p className="max-w-2xl text-base text-warm-gray-600">{info.intro}</p>
        </div>
        </div>
        <JobFeedView filters={filters} result={data?.result || null} counts={data?.counts || null} basePath={tagPath(tag)} fixedTag={tag} />
        {related.length > 0 && <nav aria-label="Related categories" className="relative z-[1] mx-auto max-w-[1200px] px-4 pb-16 sm:px-6">
          <h2 className="mb-3 text-base font-semibold tracking-[-0.02em]">{info.group === "platform" ? "Browse by niche" : "Browse by platform"}</h2>
          <ul className="flex flex-wrap gap-2">{related.map(other => <li key={other}><a href={tagPath(other)} className="inline-flex min-h-11 items-center rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-800 hover:bg-peach-100">{TAG_INFO[other].heading}</a></li>)}</ul>
        </nav>}
      </main>
      <Footer />
    </div>
  );
}
