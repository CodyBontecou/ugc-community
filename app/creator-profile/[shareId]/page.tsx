import { BrandLink } from "@/components/brand-link";
import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { profileCalendar } from "@/lib/job-board/availability-links";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { CreatorProfilePage } from "@/components/job-board/creator-profile-page";
import { profileCommunity } from "@/lib/job-board/profile-community";
import { publicBrand } from "@/lib/job-board/profile-brand";
export const dynamic = "force-dynamic";
export const metadata = { title: "Creator profile — ugc.community", robots: { index: false, follow: false } };
export default async function SharedProfilePage({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const db = (await boardBindings()).JOB_BOARD;
  const row = await db.prepare("SELECT user_id, profile_json FROM board_creator_profiles WHERE share_id=?").bind(shareId).first<{ user_id: string; profile_json: string }>();
  if (!row) notFound();
  const profile = creatorProfileSchema.parse(JSON.parse(row.profile_json));
  const [space, calendar, community, brand] = await Promise.all([visibleCreatorSpace(db, row.user_id), profileCalendar(db, row.user_id), profileCommunity(db, row.user_id, profile, "public"), publicBrand(db, row.user_id)]);
  return <div className="min-h-screen bg-warm-white"><main className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 sm:px-6 sm:py-10"><BrandLink href="/jobs" />
    <div><CreatorProfilePage brand={brand} calendar={calendar} profile={profile} community={community} space={space} reportTarget={{ source: "share", id: shareId }} eyebrowText="Creator profile" contact={<>
      <p className="text-[15px] text-warm-gray-600">Hiring creators? Post your brief for free and creators on ugc.community can apply.</p>
      <a href="/post-job" className="primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold">Post a free job</a>
    </>} /></div>
  </main></div>;
}
