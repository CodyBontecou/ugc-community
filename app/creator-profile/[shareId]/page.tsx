import { BrandLink } from "@/components/brand-link";
import { BackgroundBlobs } from "@/components/landing/background-blobs";
import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { CreatorProfilePage } from "@/components/job-board/creator-profile-page";
export const dynamic = "force-dynamic";
export const metadata = { title: "Creator profile — ugc.community", robots: { index: false, follow: false } };
export default async function SharedProfilePage({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const db = (await boardBindings()).JOB_BOARD;
  const row = await db.prepare("SELECT user_id, profile_json FROM board_creator_profiles WHERE share_id=?").bind(shareId).first<{ user_id: string; profile_json: string }>();
  if (!row) notFound();
  const space = await visibleCreatorSpace(db, row.user_id);
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><main className="container relative z-[1] max-w-6xl space-y-6 py-8 sm:py-12"><BrandLink href="/jobs" />
    <div><CreatorProfilePage profile={creatorProfileSchema.parse(JSON.parse(row.profile_json))} space={space} reportTarget={{ source: "share", id: shareId }} eyebrowText="Creator profile" contact={<>
      <p className="text-[15px] text-warm-gray-600">Hiring creators? Post your brief for free and creators on ugc.community can apply.</p>
      <a href="/post-job" className="primary-action inline-flex min-h-[54px] items-center justify-center rounded-full px-6 text-base font-semibold">Post a free job</a>
    </>} /></div>
  </main></div>;
}
