import type { Metadata } from "next";
import { JobsHeading } from "@/components/job-board/jobs-heading";
import { Navbar, BackgroundBlobs, Footer } from "@/components/landing";
import { JobFeed } from "@/components/job-board/feed";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { boardBindings } from "@/lib/job-board/bindings";
import { showcaseData } from "@/lib/public-site/feed";
import { RailLayout } from "@/components/showcase/rail";
import { EmailModal } from "@/components/showcase/email-modal";
import { ShowcaseScript } from "@/components/showcase/rail-script";
import { getServerSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";
const metadata: Metadata = { title: "UGC Jobs — ugc.community", description: "Find reviewed UGC jobs posted by brands. Search roles by keyword and compensation, with the full terms up front.", alternates: { canonical: "/jobs", types: { "application/rss+xml": "/jobs.rss" } } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Search, filter and page variants keep the /jobs canonical but stay out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { ...metadata, robots: listingRobotsMetadata(await searchParams) };
}

// Mirrors the public Worker's /jobs (lib/public-site/response.tsx), which unlocks on the session cookie alone.
export default async function JobsPage({ searchParams }: Props) {
  const [params, session, shown] = await Promise.all([searchParams, getServerSession().catch(() => null), boardBindings().then(b => showcaseData(b.JOB_BOARD, false)).catch(() => null)]);
  return (
    <div className="relative min-h-screen overflow-hidden">
      <BackgroundBlobs /><Navbar />
      <main>
        <RailLayout pool={shown?.pool || null}>
          <JobsHeading underNav={false} />
          <div data-email-modal-trigger=""><JobFeed params={params} locked={!session} /></div>
        </RailLayout>
      </main>
      <Footer />
      <EmailModal /><ShowcaseScript />
    </div>
  );
}
