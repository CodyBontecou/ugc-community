"use client";
import { Check } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { FEATURED_DAYS, FEATURED_SPOTS } from "@/lib/job-board/featured-terms";
import { UnconfirmedEmails } from "./confirm-email";
import { AccountOptIn } from "@/components/email/account-opt-in";
import { FeatureButton, FeatureNow } from "./feature-button";

const secondary = "inline-flex h-11 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";

/**
 * What happened with Featured, chosen on the form: `paid`; `confirming` (Stripe sent them back, the payment isn't
 * recorded yet); `unpaid` (they left checkout, or it couldn't open: `message` says why). Without it, they chose Standard.
 */
export type FeaturedOutcome = { status: "paid" | "confirming" } | { status: "unpaid"; cents: number; full: boolean; message?: string };

const never = () => () => {};
/** The time in the reader's own time zone, so it's left out of the server's HTML. */
function LocalTime({ iso }: { iso: string }) {
  const local = useSyncExternalStore(never, () => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), () => "");
  return <>{local || "\u00a0"}</>;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <div data-testid="submitted-featured" className="rounded-[12px] border border-field-line bg-surface px-[22px] py-5">
    <h3 className="mb-1 text-[17px] font-semibold">{title}</h3>{children}
  </div>;
}

function FeaturedCard({ jobId, outcome }: { jobId: string; outcome: FeaturedOutcome }) {
  const text = "text-sm text-warm-gray-600";
  if (outcome.status !== "unpaid") return <Card title={outcome.status === "paid" ? "Featured is paid for" : "Payment received"}>
    <p className={text}>Your {FEATURED_DAYS} days start when the job goes live. If we don’t approve it, you get a full refund.{outcome.status === "confirming" && " It can take a minute to show in your postings."}</p>
  </Card>;
  return <Card title="You haven’t been charged">
    {outcome.message && <p role="alert" className={`mb-1 ${text}`}>{outcome.message}</p>}
    {outcome.full ? <p className={text}>Your job is in review as a free listing. All {FEATURED_SPOTS} featured places are taken for now. You can feature it from your postings when one opens.</p> : <>
      <p className={`mb-3.5 ${text}`}>Your job is in review as a free listing. You can still pin it at the top of the feed for {FEATURED_DAYS} days.</p>
      <FeatureNow jobId={jobId} cents={outcome.cents} />
    </>}
  </Card>;
}

/** After posting: where the listing is in review, and Featured. Shown by the job form, and by /post-job?posted=<id> after checkout. */
export function Submitted({ jobId, submittedAt, title, company, deliverables, pay, inboxEmail, outcome }: { jobId: string; submittedAt: string; title: string; company: string; deliverables: string; pay: string; inboxEmail: string | null; outcome?: FeaturedOutcome }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  const pinned = outcome && outcome.status !== "unpaid";
  const timeline: [string, ReactNode, string][] = [
    ["Submitted", <LocalTime key="time" iso={submittedAt} />, "bg-[#0F6B33]"],
    ["Review", "We check pay, deliverables and usage rights", "border-2 border-ink"],
    [pinned ? `Live, pinned at the top for ${FEATURED_DAYS} days` : "Live in the job feed", "", "border-2 border-field-line-strong"],
    ["Applications arrive", "By email or on your site", "border-2 border-field-line-strong"],
  ];
  return <section role="status" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] overflow-hidden rounded-[12px] border border-field-line bg-surface">
    <div className="p-6 sm:p-9">
      <span aria-hidden="true" className="primary-action mb-5 flex size-12 items-center justify-center rounded-full"><Check size={24} strokeWidth={2.4} /></span>
      <h2 ref={heading} tabIndex={-1} className="mb-2 text-[28px] tracking-[-0.03em] outline-none">Your job is in the review queue</h2>
      <p className="mb-6 text-[15px] text-warm-gray-600">It will appear in the feed after it passes our daily review.{!pinned && " There’s no posting fee."}</p>
      <ol className="mb-7">
        {timeline.map(([name, note, dot], index) => <li key={name} className={`flex gap-3 ${index < timeline.length - 1 ? "pb-4" : ""}`}>
          <span aria-hidden="true" className={`mt-1 size-3 shrink-0 rounded-full ${dot}`} />
          <span><span className={`block text-sm font-semibold ${index > 1 ? "text-warm-gray-600" : "text-warm-gray-900"}`}>{name}</span>{note && <span className={`block text-[13px] text-warm-gray-600 ${index === 0 ? "font-mono" : ""}`}>{note}</span>}</span>
        </li>)}
      </ol>
      <div className="flex flex-wrap gap-2"><a href="/dashboard/postings" className={secondary}>Go to your postings</a>{jobId && <a href={`/post-job?edit=${encodeURIComponent(jobId)}`} className={secondary}>Edit this job</a>}<a href="/post-job" className={secondary}>Post another job</a></div>
    </div>
    <div className="flex flex-col gap-4 border-field-line bg-warm-gray-100 p-6 sm:p-9 dark:bg-none dark:bg-warm-white">
      <div className={`rounded-[12px] border px-[18px] py-4 ${pinned ? "border-butter bg-butter-soft" : "border-field-line bg-surface shadow-[0_12px_30px_-18px_rgba(122,52,18,0.4)]"}`}>
        <div className="flex items-start justify-between gap-3"><span className="min-w-0 break-words text-[15px] font-semibold text-warm-gray-900">{title || "Your job"}</span><span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium text-[#8A4B00] ${pinned ? "bg-white" : "bg-[#FFF4E0]"}`}>Awaiting review</span></div>
        <span className={`mt-0.5 block text-[13px] ${pinned ? "text-warm-gray-700" : "text-warm-gray-500"}`}>{company}{deliverables && ` · ${deliverables}`}</span>
        <span className="mt-3 block font-mono text-sm font-medium text-warm-gray-900">{pay}</span>
      </div>
      <UnconfirmedEmails />
      {jobId && (outcome ? <FeaturedCard jobId={jobId} outcome={outcome} /> : <Card title="Want more creators to see it?">
        <p className="mb-3.5 text-sm text-warm-gray-600">Featured listings sit at the top of the feed after approval and lead the Monday jobs email. Everything starts when the listing is published.</p>
        <FeatureButton jobId={jobId} inboxEmail={inboxEmail} defaultBoost={false} />
      </Card>)}
      <AccountOptIn list="creators" source="posted" framed />
    </div>
  </section>;
}
