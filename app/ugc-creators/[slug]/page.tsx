import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SitePage } from "@/components/showcase/page-shell";
import { CreatorPublicPageView, creatorPageMeta } from "@/components/job-board/creator-public-page";
import { CreatorSpaceSection } from "@/components/job-board/creator-profile-page";
import { firstName } from "@/components/job-board/creator-display";
import { boardBindings } from "@/lib/job-board/access";
import { profileCalendar } from "@/lib/job-board/availability-links";
import { publicCreator } from "@/lib/job-board/profiles";
import { profileCommunity } from "@/lib/job-board/profile-community";
import { publicBrand } from "@/lib/job-board/profile-brand";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { getServerSession } from "@/lib/auth/session";
import { creatorTakesInvites, invitableListings } from "@/lib/job-board/invites";
import { InviteToApply } from "@/components/community/invite-to-apply";
import { OwnProfileMarker } from "@/components/analytics/own-profile-marker";

// Only creators who opted in to search are here; anyone else (or anyone who opted out) gets a 404.
export const dynamic = "force-dynamic";

const loadCreator = cache(async (slug: string) => publicCreator((await boardBindings()).JOB_BOARD, slug));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const creator = await loadCreator((await params).slug);
  if (!creator) return { title: "Creator not found — ugc.community", robots: { index: false } };
  const { title, description, canonical } = creatorPageMeta(creator);
  return { title, description, alternates: { canonical }, openGraph: { title, url: `https://ugc.community${canonical}`, type: "profile" } };
}

/**
 * Signed-in visitors (and creators with a custom space or shared calendar) get this page. Signed-out visitors get the
 * same markup from the public Worker (lib/public-site/creator-page.ts), which skips the slow Next start-up.
 */
export default async function CreatorPage({ params }: { params: Promise<{ slug: string }> }) {
  const creator = await loadCreator((await params).slug);
  if (!creator) notFound();
  const db = (await boardBindings()).JOB_BOARD;
  const [space, calendar, community, brand] = await Promise.all([visibleCreatorSpace(db, creator.userId), profileCalendar(db, creator.userId), profileCommunity(db, creator.userId, creator.profile, "public"), publicBrand(db, creator.userId)]);
  // A signed-in brand with a live listing can invite this creator (unless they turned invites off).
  const session = await getServerSession().catch(() => null);
  const listings = session && await creatorTakesInvites(db, creator.userId) ? await invitableListings(db, session.user.id, creator.userId) : [];
  return <SitePage>
    <OwnProfileMarker creatorUserId={creator.userId} viewerId={session?.user.id ?? null} />
    <CreatorPublicPageView creator={creator} brand={brand} community={community} calendar={calendar}
      spaceSection={space && <CreatorSpaceSection profile={creator.profile} space={space} reportTarget={{ source: "public", id: creator.slug }} />}
      invite={listings.length ? <InviteToApply creatorSlug={creator.slug} firstName={firstName(creator.profile.name)} listings={listings} /> : undefined} />
  </SitePage>;
}
