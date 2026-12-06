import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { listPortfolio, refreshUploads } from "@/lib/job-board/portfolio";
import { streamConfig } from "@/lib/job-board/stream";
import { PortfolioEditor } from "@/components/community/portfolio-editor";
export const dynamic = "force-dynamic";
export const metadata = { title: "Portfolio — ugc.community", robots: { index: false, follow: false } };

export default async function PortfolioPage() {
  const session = await getServerSession();
  if (!session) return null; // Dashboard layout handles sign-in and account status.
  const db = (await boardBindings()).JOB_BOARD;
  const stream = streamConfig();
  let items, saved;
  try {
    if (stream) await refreshUploads(db, stream, session.user.id);
    [items, saved] = await Promise.all([listPortfolio(db, session.user.id), getCreatorProfile(db, session.user.id)]);
  } catch (error) {
    console.error("Portfolio unavailable", error);
    return <section role="alert" className="rounded-[12px] border border-field-line bg-surface p-6"><h1 className="text-2xl">Your portfolio is temporarily unavailable</h1><p className="mt-3 text-sm text-warm-gray-600">Please try again shortly. Nothing you added is lost.</p></section>;
  }
  const publicHref = saved?.searchable && saved.publicSlug ? `/ugc-creators/${saved.publicSlug}` : saved ? `/creator-profile/${saved.shareId}` : null;
  return <section className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-[32px] leading-[1.05] tracking-[-0.035em]">Portfolio</h1>
        <p className="mt-2 text-[15px] text-warm-gray-600">Add your best videos, tag what each one shows, and pick three to feature.</p></div>
    </div>
    <PortfolioEditor initialItems={items} uploadsEnabled={Boolean(stream)} publicHref={publicHref} hasProfile={Boolean(saved)}
      initialRates={saved?.profile.rates ?? null} initialVisibility={saved?.profile.ratesVisibility ?? "applications"} />
  </section>;
}
