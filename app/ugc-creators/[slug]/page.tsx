import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
import { CreatorProfileView } from "@/components/job-board/creator-profile-view";
import { boardBindings } from "@/lib/job-board/access";
import { publicCreator } from "@/lib/job-board/profiles";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { creatorProfileData } from "@/lib/seo/creator-profile";
import { jsonLd } from "@/lib/seo/job-posting";

// Only creators who opted in to search are here; anyone else (or anyone who opted out) gets a 404.
export const dynamic = "force-dynamic";

const loadCreator = cache(async (slug: string) => publicCreator((await boardBindings()).JOB_BOARD, slug));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const creator = await loadCreator((await params).slug);
  if (!creator) return { title: "Creator not found — ugc.community", robots: { index: false } };
  const { profile } = creator;
  const title = `${profile.name}: ${profile.headline} — UGC creator`;
  const description = profile.bio.replace(/\s+/g, " ").trim();
  return {
    title, description: description.length <= 158 ? description : `${description.slice(0, 157).replace(/\s+\S*$/, "")}…`,
    alternates: { canonical: `/ugc-creators/${creator.slug}` },
    openGraph: { title, url: `https://ugc.community/ugc-creators/${creator.slug}`, type: "profile" },
  };
}

export default async function CreatorPage({ params }: { params: Promise<{ slug: string }> }) {
  const creator = await loadCreator((await params).slug);
  if (!creator) notFound();
  const space = await visibleCreatorSpace((await boardBindings()).JOB_BOARD, creator.userId);
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><Navbar /><main className="container relative z-[1] max-w-2xl space-y-6 pt-28 pb-20 sm:pt-32">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(creatorProfileData(creator.profile, creator.slug, creator.updatedAt)) }} />
    <a href="/ugc-creators" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-700 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />All UGC creators</a>
    <CreatorProfileView profile={creator.profile} headingLevel={1} space={space} reportTarget={{ source: "public", id: creator.slug }} />
    <div className="flex flex-col items-start gap-3 rounded-[28px] bg-gradient-to-r from-glow-sun to-glow-peach p-6 sm:flex-row sm:items-center sm:justify-between"><p className="font-semibold text-warm-gray-900">Want to work with {creator.profile.name.split(/\s+/)[0]}? Post your brief for free.</p><a href="/post-job" className="primary-action inline-flex min-h-12 items-center rounded-full px-6 font-semibold">Post a free job</a></div>
    <p className="text-xs text-warm-gray-600">Profile written by the creator. ugc.community doesn’t verify follower counts or past work.</p>
  </main><Footer /></div>;
}
