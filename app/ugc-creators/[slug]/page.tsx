import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Navbar, Footer } from "@/components/landing";
import { CreatorProfilePage } from "@/components/job-board/creator-profile-page";
import { firstName } from "@/components/job-board/creator-display";
import { boardBindings } from "@/lib/job-board/access";
import { profileCalendar } from "@/lib/job-board/availability-links";
import { publicCreator } from "@/lib/job-board/profiles";
import { profileCommunity } from "@/lib/job-board/profile-community";
import { publicBrand } from "@/lib/job-board/profile-brand";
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
  const db = (await boardBindings()).JOB_BOARD;
  const [space, calendar, community, brand] = await Promise.all([visibleCreatorSpace(db, creator.userId), profileCalendar(db, creator.userId), profileCommunity(db, creator.userId, creator.profile, "public"), publicBrand(db, creator.userId)]);
  const first = firstName(creator.profile.name);
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 sunset-fill md:mt-16" /><main className="mx-auto max-w-[1200px] px-4 pb-24 pt-6 sm:px-6">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(creatorProfileData(creator.profile, creator.slug, creator.updatedAt)) }} />
    <a href="/ugc-creators" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-700 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />All UGC creators</a>
    <CreatorProfilePage brand={brand} calendar={calendar} profile={creator.profile} community={community} space={space} reportTarget={{ source: "public", id: creator.slug }} contact={<>
      <p className="text-[15px] text-warm-gray-600">Post your brief for free. Once it’s reviewed and live, {first} and other creators can find it on the job board and apply.</p>
      <a href="/post-job" className="primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold">Post a free job</a>
      <a href={`/ugc-creators/${creator.slug}/kit`} className="inline-flex h-11 items-center justify-center rounded-[8px] border border-field-line bg-surface px-[18px] text-[15px] font-semibold text-warm-gray-900 hover:bg-peach-100">Media kit</a>
    </>} />
  </main><Footer /></div>;
}
