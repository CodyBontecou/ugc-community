import type { Metadata } from "next";
import { Navbar, BackgroundBlobs, Hero, FAQ, Footer, AudienceCards } from "@/components/landing";
import { JobFeed } from "@/components/job-board/feed";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Search, filter and page variants (/?pay=cash) keep the / canonical but stay out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const robots = listingRobotsMetadata(await searchParams);
  return robots ? { robots } : {};
}

export default async function HomePage({ searchParams }: Props) {
  return (
    <div className="relative overflow-hidden">
      <BackgroundBlobs />
      <Navbar />
      <main>
        <Hero />
        <JobFeed params={await searchParams} basePath="/" />
        <AudienceCards />
        <FAQ />
      </main>
      <Footer />
    </div>
  );
}
