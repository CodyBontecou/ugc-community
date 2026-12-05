import { BrandLink } from "@/components/brand-link";
import { BackgroundBlobs } from "@/components/landing/background-blobs";
import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { CreatorProfileView } from "@/components/job-board/creator-profile-view";
export const dynamic = "force-dynamic";
export const metadata = { title: "Creator profile — ugc.community", robots: { index: false, follow: false } };
export default async function SharedProfilePage({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const row = await (await boardBindings()).JOB_BOARD.prepare("SELECT profile_json FROM board_creator_profiles WHERE share_id=?").bind(shareId).first<{ profile_json: string }>();
  if (!row) notFound();
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><main className="container relative z-[1] max-w-2xl space-y-6 py-10 sm:py-16"><BrandLink href="/jobs" /><CreatorProfileView profile={creatorProfileSchema.parse(JSON.parse(row.profile_json))} /><div className="flex flex-col items-start gap-3 rounded-[28px] bg-gradient-to-r from-glow-sun to-glow-peach p-6 sm:flex-row sm:items-center sm:justify-between"><p className="font-semibold text-warm-gray-900">Hiring creators? Post a job for free.</p><a href="/post-job" className="primary-action inline-flex min-h-12 items-center rounded-full px-6 font-semibold">Post a free job</a></div></main></div>;
}
