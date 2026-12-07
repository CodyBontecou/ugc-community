import type { Metadata } from "next";
import { Navbar, BackgroundBlobs, FAQ, Footer, AudienceCards } from "@/components/landing";
import { JobFeed } from "@/components/job-board/feed";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { boardBindings, markPublicFeedReady } from "@/lib/job-board/bindings";
import { feedFilters, showcaseData, unfiltered } from "@/lib/public-site/feed";
import { HomeShowcase } from "@/components/showcase/home";
import { RailLayout } from "@/components/showcase/rail";
import { EmailModal } from "@/components/showcase/email-modal";
import { ShowcaseScript } from "@/components/showcase/rail-script";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Search, filter and page variants (/?pay=cash) keep the / canonical but stay out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const robots = listingRobotsMetadata(await searchParams);
  return robots ? { robots } : {};
}

// Mirrors the public Worker's homepage (lib/public-site/response.tsx): the v3 showcase, or the feed for an old filtered link.
export default async function HomePage({ searchParams }: Props) {
  const params = await searchParams;
  const showcase = unfiltered(feedFilters(params));
  let shown: Awaited<ReturnType<typeof showcaseData>> | null = null;
  try {
    shown = await showcaseData((await boardBindings()).JOB_BOARD, showcase);
    if (showcase) await markPublicFeedReady(shown.validUntil);
  } catch { /* Show a truthful unavailable state. */ }
  return (
    <div className="relative overflow-hidden">
      <BackgroundBlobs />
      <Navbar />
      <main>
        <RailLayout pool={shown?.pool || null}>
          {showcase ? <HomeShowcase data={shown?.home || null} /> : <div data-email-modal-trigger=""><JobFeed params={params} basePath="/" /></div>}
          <AudienceCards />
          <FAQ />
        </RailLayout>
      </main>
      <Footer />
      <EmailModal /><ShowcaseScript />
    </div>
  );
}
