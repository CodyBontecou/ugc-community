import type { Metadata } from "next";
import { JobFeed } from "@/components/job-board/feed";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { boardBindings, markPublicFeedReady } from "@/lib/job-board/bindings";
import { feedFilters, showcaseData, unfiltered } from "@/lib/public-site/feed";
import { topOptions } from "@/lib/job-board/showcase";
import { HomeBar, HomeShowcase } from "@/components/showcase/home";
import { Shell } from "@/components/showcase/shell";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { ShowcaseScript } from "@/components/showcase/rail-script";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Search, filter and page variants (/?pay=cash) keep the / canonical but stay out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const robots = listingRobotsMetadata(await searchParams);
  return robots ? { robots } : {};
}

// Mirrors the public Worker's homepage (lib/public-site/response.tsx): the feed-first homepage, or the feed for an old filtered link.
export default async function HomePage({ searchParams }: Props) {
  const params = await searchParams;
  const showcase = unfiltered(feedFilters(params));
  let shown: Awaited<ReturnType<typeof showcaseData>> | null = null;
  if (showcase) {
    try {
      shown = await showcaseData((await boardBindings()).JOB_BOARD, true, topOptions(params));
      await markPublicFeedReady(shown.validUntil);
    } catch { /* Show a truthful unavailable state. */ }
  }
  return (
    <Shell sub={showcase ? <HomeBar data={shown?.home || null} creators={shown?.creators || null} /> : undefined}>
      {showcase ? <HomeShowcase data={shown?.home || null} creators={shown?.creators || null} /> : <><JobFeed params={params} basePath="/" browse /><div className="mx-auto max-w-5xl px-4"><ShellFooter /></div></>}
      <ShowcaseScript />
    </Shell>
  );
}
