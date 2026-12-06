import type { Metadata } from "next";
import { JobsHeading } from "@/components/job-board/jobs-heading";
import { Navbar, BackgroundBlobs, Footer } from "@/components/landing";
import { JobFeed } from "@/components/job-board/feed";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";

export const dynamic = "force-dynamic";
const metadata: Metadata = { title: "UGC Jobs — ugc.community", description: "Find reviewed UGC jobs posted by brands. Search roles by keyword and compensation, with the full terms up front.", alternates: { canonical: "/jobs", types: { "application/rss+xml": "/jobs.rss" } } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Search, filter and page variants keep the /jobs canonical but stay out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { ...metadata, robots: listingRobotsMetadata(await searchParams) };
}

export default async function JobsPage({ searchParams }: Props) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <BackgroundBlobs /><Navbar />
      <main>
        <JobsHeading />
        <JobFeed params={await searchParams} />
      </main>
      <Footer />
    </div>
  );
}
