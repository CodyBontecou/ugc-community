import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { CreatorProfileLayout } from "./creator-profile-layout";
import { firstName } from "./creator-display";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import type { PublicBrand } from "@/lib/job-board/profile-brand-shared";
import type { ProfileCommunity } from "@/components/community/profile-sections";
import { creatorProfileData } from "@/lib/seo/creator-profile";
import { jsonLd } from "@/lib/seo/job-posting";

/**
 * A public creator profile (/ugc-creators/<slug>), shared by the Next page and the public Worker
 * (lib/public-site/creator-page.ts), which renders it for signed-out visitors without loading Next.
 */
export interface PublicCreatorPage {
  creator: { profile: CreatorProfile; slug: string; updatedAt: string };
  brand: PublicBrand | null;
  community: ProfileCommunity;
  calendar: { chip: string | null; href: string } | null;
}

/** Title, description and canonical path, for Next's metadata and the Worker's head. */
export function creatorPageMeta({ profile, slug }: { profile: CreatorProfile; slug: string }) {
  const title = `${profile.name}: ${profile.headline} — UGC creator`;
  const description = profile.bio.replace(/\s+/g, " ").trim();
  return { title, description: description.length <= 158 ? description : `${description.slice(0, 157).replace(/\s+\S*$/, "")}…`, canonical: `/ugc-creators/${slug}` };
}

/**
 * The page body. `invite` replaces the "Post a free job" pitch for a signed-in brand that can invite this creator;
 * `spaceSection` is the creator's custom space (CreatorSpaceSection), which only the Next page renders.
 */
export function CreatorPublicPageView({ creator, brand, community, calendar, invite, spaceSection }: PublicCreatorPage & { invite?: ReactNode; spaceSection?: ReactNode }) {
  const first = firstName(creator.profile.name);
  return <main className="pt-2">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(creatorProfileData(creator.profile, creator.slug, creator.updatedAt)) }} />
    <a href="/ugc-creators" className="mb-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-700 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />All UGC creators</a>
    <CreatorProfileLayout brand={brand} calendar={calendar} profile={creator.profile} community={community} spaceSection={spaceSection} contact={<>
      {invite ?? <>
        <p className="text-[15px] text-warm-gray-600">Post your brief for free. Once it’s reviewed and live, {first} and other creators can find it on the job board and apply.</p>
        <a href="/post-job" className="primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold">Post a free job</a>
      </>}
      <a href={`/ugc-creators/${creator.slug}/kit`} className="inline-flex h-11 items-center justify-center rounded-[8px] border border-field-line bg-surface px-[18px] text-[15px] font-semibold text-warm-gray-900 hover:bg-peach-100">Media kit</a>
    </>} />
  </main>;
}
