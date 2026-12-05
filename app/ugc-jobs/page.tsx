import type { Metadata } from "next";
import { Navbar, BackgroundBlobs, Footer } from "@/components/landing";
import { boardBindings } from "@/lib/job-board/bindings";
import { boardFilterCounts } from "@/lib/job-board/search";
import { NICHES, PLATFORM_TAGS, REACH_TAGS, TAG_INFO, tagPath, type Tag } from "@/lib/job-board/tags";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Browse UGC jobs by platform and niche — ugc.community",
  description: "UGC jobs for TikTok, Instagram Reels and YouTube Shorts, and for beauty, fitness, tech, food and more niches. Reviewed listings with the pay up front.",
  alternates: { canonical: "/ugc-jobs" },
};

export default async function TagIndexPage() {
  let counts: Record<string, number> = {};
  try { counts = (await boardFilterCounts((await boardBindings()).JOB_BOARD)).tags; } catch { /* Show the categories without counts. */ }
  const group = (title: string, tags: readonly Tag[]) => <section className="mb-10">
    <h2 className="mb-4 font-[family-name:var(--font-body)] text-lg font-semibold">{title}</h2>
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{tags.map(tag => <li key={tag}>
      <a href={tagPath(tag)} className="flex min-h-16 items-center justify-between gap-3 rounded-2xl border border-peach-200 bg-surface px-5 py-4 shadow-warm hover:bg-peach-100">
        <span className="font-semibold text-warm-gray-900">{TAG_INFO[tag].heading}</span>
        <span className="rounded-full bg-peach-100 px-2.5 py-0.5 text-xs tabular-nums text-clay">{counts[tag] || 0} open</span>
      </a></li>)}</ul>
  </section>;
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><Navbar />
    <main className="container relative z-[1] max-w-6xl pb-20 pt-28 sm:pt-36">
      <h1 className="mb-3 text-[clamp(2.5rem,6vw,4.25rem)] leading-[1] tracking-[-0.02em]">Browse UGC jobs</h1>
      <p className="mb-10 max-w-2xl text-base text-warm-gray-600 sm:text-lg">Find briefs for the platform you create on and the niche you know. Every listing is reviewed and shows the pay up front.</p>
      {group("By platform", PLATFORM_TAGS)}{group("By niche", NICHES)}{group("Where you live", REACH_TAGS)}
      <a href="/jobs" className="inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">All UGC jobs</a>
    </main><Footer /></div>;
}
