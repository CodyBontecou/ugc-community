import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { listCreatorCollabs } from "@/lib/job-board/collabs";
import { listPortfolio } from "@/lib/job-board/portfolio";
import { VerifiedWorkManager } from "@/components/community/verified-work-manager";
export const dynamic = "force-dynamic";
export const metadata = { title: "Verified work — ugc.community", robots: { index: false, follow: false } };

export default async function VerifiedWorkPage() {
  const session = await getServerSession();
  if (!session) return null; // Dashboard layout handles sign-in and account status.
  let collabs, videos;
  try {
    const db = (await boardBindings()).JOB_BOARD;
    [collabs, videos] = await Promise.all([listCreatorCollabs(db, session.user.id), listPortfolio(db, session.user.id)]);
  } catch (error) {
    console.error("Verified work unavailable", error);
    return <section role="alert" className="rounded-[12px] border border-field-line bg-surface p-6"><h1 className="text-2xl">Verified work is temporarily unavailable</h1><p className="mt-3 text-sm text-warm-gray-600">Please try again shortly.</p></section>;
  }
  return <section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-[32px] leading-[1.05] tracking-[-0.035em]">Verified work</h1>
        <p className="mt-2 max-w-[640px] text-[15px] text-warm-gray-600">Jobs brands confirmed. You choose what shows on your profile; what brands wrote stays as they wrote it.</p></div>
      <a href="/dashboard#applications" className="inline-flex h-10 items-center rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100">Ask a brand to confirm</a>
    </div>
    <VerifiedWorkManager initial={collabs} videos={videos.filter(video => !video.hidden).map(video => ({ id: video.id, title: video.title }))} />
  </section>;
}
