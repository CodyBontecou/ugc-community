import type { Metadata } from "next";
import { Navbar, Footer } from "@/components/landing";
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
    <h2 className="mb-3 text-lg font-semibold tracking-[-0.02em]">{title}</h2>
    <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{tags.map(tag => <li key={tag}>
      <a href={tagPath(tag)} className="flex min-h-14 items-center justify-between gap-3 rounded-[12px] border border-field-line bg-surface px-4 py-3 transition-colors hover:bg-peach-100">
        <span className="font-semibold text-warm-gray-900">{TAG_INFO[tag].heading}</span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-warm-gray-600">{counts[tag] || 0} open</span>
      </a></li>)}</ul>
  </section>;
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)] md:mt-16" />
    <main className="mx-auto max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <h1 className="mb-2 text-[clamp(2.25rem,5vw,3rem)] leading-[1.05] tracking-[-0.045em]">Browse UGC jobs</h1>
      <p className="mb-10 max-w-2xl text-base text-warm-gray-600 sm:text-lg">Find briefs for the platform you create on and the niche you know. Every listing is reviewed and shows the pay up front.</p>
      {group("By platform", PLATFORM_TAGS)}{group("By niche", NICHES)}{group("Where you live", REACH_TAGS)}
      <a href="/jobs" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-900 underline-offset-4 hover:underline">All UGC jobs <span aria-hidden="true">→</span></a>
    </main><Footer /></div>;
}
