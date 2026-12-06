import type { Metadata } from "next";
import { BrandLink } from "@/components/brand-link";
import { boardBindings } from "@/lib/job-board/access";
import { collabForToken } from "@/lib/job-board/collabs";
import { BrandConfirm } from "@/components/community/brand-confirm";
export const dynamic = "force-dynamic";
// The token is in the URL: keep it out of search engines and out of Referer headers.
export const metadata: Metadata = { title: "Confirm a hire — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };

const shortDate = (value: string | number) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export default async function ConfirmHirePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ answer?: string; report?: string }> }) {
  const { token } = await params;
  const query = await searchParams;
  const view = await collabForToken((await boardBindings()).JOB_BOARD, token).catch(() => null);
  const shell = (body: React.ReactNode) => <div className="min-h-screen bg-warm-white"><main className="mx-auto max-w-[640px] space-y-6 px-4 py-8 sm:py-12"><BrandLink href="/jobs" />{body}
    <section className="rounded-[12px] border border-field-line bg-surface p-5 text-[13px] text-warm-gray-600"><h2 className="mb-1 text-sm font-semibold text-warm-gray-900">What “verified” means</h2>
      <p>The address that received the creator’s application confirmed the hire. We don’t check deliverables, payment or results.</p></section>
  </main></div>;
  const card = "rounded-[14px] border border-field-line bg-surface p-6 sm:p-8";
  if (!view) return shell(<section className={card}><h1 className="mb-2 text-2xl tracking-[-0.02em]">This link isn’t valid</h1><p className="text-[15px] text-warm-gray-700">Check that you opened the whole link from the email. If it still doesn’t work, the request may have been withdrawn.</p></section>);
  if (view.state === "expired") return shell(<section className={card}><p className="mb-1 text-sm text-warm-gray-600">Link expired</p><h1 className="mb-2 text-2xl tracking-[-0.02em]">This link has expired</h1><p className="text-[15px] text-warm-gray-700">Requests stay open for 14 days. Nothing was added to the creator’s profile.</p></section>);
  if (view.state === "confirmed" || view.state === "declined") return shell(<section className={card}><p className="mb-1 text-sm text-warm-gray-600">Link already used</p>
    <h1 className="mb-2 text-2xl tracking-[-0.02em]">{view.state === "confirmed" ? "This hire is already confirmed" : "This request was already answered"}</h1>
    <p className="text-[15px] text-warm-gray-700">Someone at {view.company} answered on {view.decidedAt ? shortDate(view.decidedAt) : "an earlier date"}. To change the answer, reply to the email we sent you.</p></section>);
  if (view.state === "closed") return shell(<section className={card}><h1 className="mb-2 text-2xl tracking-[-0.02em]">This request is closed</h1><p className="text-[15px] text-warm-gray-700">The creator withdrew it, or ugc.community closed it. There’s nothing to do.</p></section>);
  return shell(<BrandConfirm token={token} creatorName={view.creatorName} company={view.company} jobTitle={view.jobTitle} appliedOn={shortDate(view.appliedAt)}
    note={view.note} recipient={view.recipient} profileHref={view.publicSlug ? `/ugc-creators/${view.publicSlug}` : null}
    initialAnswer={query.answer === "yes" ? "yes" : query.answer === "no" ? "no" : null} openReport={query.report === "1"} />);
}
