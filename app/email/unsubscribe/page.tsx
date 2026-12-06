import type { Metadata } from "next";
import { boardBindings } from "@/lib/job-board/access";
import { subscriberByToken } from "@/lib/email-list/store";
import { EmailPage, card, primary, secondary } from "@/components/email/email-page";

export const metadata: Metadata = { title: "Email preferences — ugc.community", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const NAMES = { jobs: "Monday jobs", creators: "the weekly creator list" } as const;
const REASONS = [["too_often", "Too often"], ["not_a_fit", "Jobs aren’t a fit"], ["found_work", "Found work"], ["other", "Something else"]] as const;

/**
 * The footer link in every list email. Opening it changes nothing (mail scanners open every link): the person
 * presses Unsubscribe, which posts to /api/email/unsubscribe. No sign-in: the token in the link is the permission.
 */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const subscriber = await subscriberByToken((await boardBindings()).JOB_BOARD, params.token).catch(() => null);
  if (!subscriber || params.invalid) return <EmailPage><section className={card}>
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">This link doesn’t work</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">It may have been copied only in part. Use the Unsubscribe link in one of our emails, or sign in and change it in Email preferences.</p>
    <a href="/dashboard/settings#email" className={secondary}>Email preferences</a>
  </section></EmailPage>;
  const name = NAMES[subscriber.list];
  const alerts = (await (await boardBindings()).JOB_BOARD.prepare("SELECT COUNT(*) AS n FROM board_alerts WHERE email=? AND unsubscribed_at IS NULL").bind(subscriber.email).first<{ n: number }>().catch(() => null))?.n ?? 0;
  const hidden = <input type="hidden" name="token" value={params.token} />;
  if (params.error) return <EmailPage><section className={card} role="alert">
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">That didn’t save</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">Try again in a moment.</p>
    <form method="post" action="/api/email/unsubscribe">{hidden}<button type="submit" className={secondary}>Unsubscribe</button></form>
  </section></EmailPage>;
  if (subscriber.status === "unsubscribed") return <EmailPage><section className={card}>
    <h1 role="status" className="mb-2 text-[28px] tracking-[-0.03em]">You’re unsubscribed</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600"><span className="[overflow-wrap:anywhere] font-mono text-sm">{subscriber.email}</span> won’t get {name} any more. Account emails, like sign-in links and application receipts, still arrive.</p>
    {params.thanks ? <p role="status" className="mb-6 text-sm text-warm-gray-700">Thanks, that helps.</p> : !subscriber.unsubscribe_reason && <form method="post" action="/api/email/unsubscribe" className="mb-6">
      {hidden}<input type="hidden" name="action" value="reason" />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Mind telling us why? <span className="font-normal text-warm-gray-500">(optional)</span></legend>
        <div className="flex flex-wrap gap-2">{REASONS.map(([value, label]) => <button key={value} type="submit" name="reason" value={value} className={secondary}>{label}</button>)}</div>
      </fieldset>
    </form>}
    {params.alerts === "0" && <p role="status" className="mb-6 text-sm text-warm-gray-700">Your job alerts are off too.</p>}
    {alerts > 0 && <form method="post" action="/api/email/unsubscribe" className="mb-6 rounded-[8px] border border-field-line px-4 py-3.5">{hidden}<input type="hidden" name="action" value="alerts" />
      <p className="mb-2.5 text-sm text-warm-gray-700">This address also has {alerts === 1 ? "a job alert" : `${alerts} job alerts`} for saved searches.</p>
      <button type="submit" className={secondary}>Stop {alerts === 1 ? "It" : "Them"} Too</button>
    </form>}
    {subscriber.confirmed_at && <form method="post" action="/api/email/unsubscribe">{hidden}<input type="hidden" name="action" value="resubscribe" /><button type="submit" className={secondary}>Resubscribe</button></form>}
  </section></EmailPage>;
  return <EmailPage><section className={card}>
    {params.back && <p role="status" className="mb-4 rounded-[8px] bg-success-soft px-3 py-2 text-sm text-success">You’re back on the list.</p>}
    <h1 className="mb-2 text-[28px] tracking-[-0.03em]">Unsubscribe from {name}?</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">We’ll stop sending it to <span className="[overflow-wrap:anywhere] font-mono text-sm">{subscriber.email}</span>{subscriber.status === "pending" ? ", and the confirmation link will do nothing" : ""}.</p>
    <form method="post" action="/api/email/unsubscribe">{hidden}<button type="submit" className={primary}>Unsubscribe</button></form>
  </section></EmailPage>;
}
