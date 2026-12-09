import type { Metadata } from "next";
import { JobFeed } from "@/components/job-board/feed";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { Shell } from "@/components/showcase/shell";
import { ShellFooter } from "@/components/showcase/shell-footer";
import { EmailModal } from "@/components/showcase/email-modal";
import { ShowcaseScript } from "@/components/showcase/rail-script";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";
const metadata: Metadata = { title: "UGC Jobs — ugc.community", description: "Find reviewed UGC jobs posted by brands. Search roles by keyword and compensation, with the full terms up front.", alternates: { canonical: "/jobs", types: { "application/rss+xml": "/jobs.rss" } } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Search, filter and page variants keep the /jobs canonical but stay out of the index.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { ...metadata, robots: listingRobotsMetadata(await searchParams) };
}

// Mirrors the public Worker's /jobs (lib/public-site/response.tsx): open to everyone; a session cookie unlocks the filters.
export default async function JobsPage({ searchParams }: Props) {
  const [params, jar] = await Promise.all([searchParams, cookies()]);
  return (
    <Shell>
      <JobFeed params={params} browse locked={!jar.getAll().some(c => /^(?:__Secure-)?better-auth\.session_token$/.test(c.name))} />
      <div className="mx-auto max-w-5xl px-4"><ShellFooter /></div>
      <EmailModal /><ShowcaseScript />
    </Shell>
  );
}
