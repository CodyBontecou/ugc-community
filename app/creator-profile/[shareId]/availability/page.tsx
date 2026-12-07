import { notFound } from "next/navigation";
import { BrandLink } from "@/components/brand-link";
import { AvailabilityCalendar } from "@/components/job-board/availability-calendar";
import { boardBindings } from "@/lib/job-board/access";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { sharedAvailability } from "@/lib/job-board/availability";
import { publicBrand } from "@/lib/job-board/profile-brand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Availability — ugc.community", robots: { index: false, follow: false } };

export default async function SharedAvailabilityPage({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const db = (await boardBindings()).JOB_BOARD;
  const row = await db.prepare("SELECT user_id, profile_json FROM board_creator_profiles WHERE share_id=?").bind(shareId).first<{ user_id: string; profile_json: string }>();
  const availability = row ? await sharedAvailability(db, row.user_id) : null;
  if (!row || !availability) notFound();
  const profile = creatorProfileSchema.parse(JSON.parse(row.profile_json));
  return <div className="min-h-screen bg-warm-white"><main className="mx-auto max-w-[1200px] space-y-8 px-4 py-8 sm:px-6 sm:py-10"><BrandLink href="/jobs" />
    <AvailabilityCalendar brand={await publicBrand(db, row.user_id)} name={profile.name} headline={profile.headline} availability={availability} profileHref={`/creator-profile/${shareId}`} />
  </main></div>;
}
