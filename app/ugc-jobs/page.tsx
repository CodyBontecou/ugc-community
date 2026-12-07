import type { Metadata } from "next";
import { RailPage } from "@/components/showcase/page-shell";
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
  let counts: Record<string, number> = {}, total: number | undefined;
  try { const all = await boardFilterCounts((await boardBindings()).JOB_BOARD); counts = all.tags; total = all.total; } catch { /* Show the categories without counts. */ }
  const group = (title: string, tags: readonly Tag[]) => <section className="mb-10">
    <h2 className="mb-3 text-[14px] font-bold">{title}</h2>
    <ul className="grid gap-2.5 @lg:grid-cols-2 @3xl:grid-cols-3">{tags.map(tag => <li key={tag}>
      <a href={tagPath(tag)} className="flex min-h-14 items-center justify-between gap-3 rounded-[10px] border border-field-line bg-surface px-4 py-3 transition-colors hover:border-field-line-strong">
        <span className="min-w-0 text-[14px] font-bold text-warm-gray-900">{TAG_INFO[tag].heading}</span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-warm-gray-600">{counts[tag] || 0} open</span>
      </a></li>)}</ul>
  </section>;
  return <RailPage total={total}>
    <main className="pt-6">
      <h1 className="mb-2 text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em]">Browse UGC jobs</h1>
      <p className="mb-10 max-w-2xl text-[15px] leading-[1.6] text-warm-gray-600">Find briefs for the platform you create on and the niche you know. Every listing is reviewed and shows the pay up front.</p>
      {group("By platform", PLATFORM_TAGS)}{group("By niche", NICHES)}{group("Where you live", REACH_TAGS)}
      <a href="/jobs" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-900 underline-offset-4 hover:underline">All UGC jobs <span aria-hidden="true">→</span></a>
    </main>
  </RailPage>;
}
