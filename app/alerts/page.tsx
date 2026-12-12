import type { Metadata } from "next";
import { EmailPage, card, secondary, DoneIcon } from "@/components/email/email-page";
import { boardBindings } from "@/lib/job-board/access";
import { alertsForToken, describeAlert, type Alert } from "@/lib/job-board/alerts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Job alerts — ugc.community", robots: { index: false, follow: false } };

const STATUS: Record<string, { title: string; body: string }> = {
  "check-email": { title: "Check your inbox", body: "We sent you an email. Confirm your alert from it and we’ll start sending new jobs that match." },
  active: { title: "Your alert is on", body: "You’re signed in with that address, so there’s nothing to confirm. New matching jobs will arrive by email." },
  invalid: { title: "That alert couldn’t be saved", body: "Check the email address and try again from the job board." },
  verify: { title: "Turn on JavaScript to sign up", body: "We check that sign-ups come from a person, and that check needs JavaScript. Turn it on, or sign in, and try again from the job board." },
  busy: { title: "Try again in a minute", body: "We couldn’t save your alert just now. Please try again shortly." },
  "invalid-link": { title: "This link doesn’t work", body: "It may be incomplete. Open the latest alert email we sent and use its link." },
};
const DONE: Record<string, string> = {
  confirm: "Confirmed. New matching jobs will arrive by email.", unsubscribe: "Unsubscribed from that alert.",
  unsubscribe_all: "Done. This address won’t get job alerts or Monday emails from ugc.community any more.", limit: "You already have 10 alerts. Unsubscribe from one, then confirm this one.", daily: "You’ll get that alert daily.", weekly: "You’ll get that alert weekly.",
};

const button = "inline-flex h-9 items-center rounded-[6px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100";

function Action({ token, action, id, children, primary }: { token: string; action: string; id?: string; children: React.ReactNode; primary?: boolean }) {
  return <form method="post" action="/api/job-board/alerts/manage" className="inline">
    <input type="hidden" name="token" value={token} /><input type="hidden" name="action" value={action} />{id && <input type="hidden" name="id" value={id} />}
    <button className={primary ? "primary-action inline-flex min-h-11 items-center justify-center rounded-[6px] px-5 text-[15px] font-semibold" : button}>{children}</button>
  </form>;
}

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ token?: string; status?: string; done?: string }> }) {
  const { token, status, done } = await searchParams;
  let found: Awaited<ReturnType<typeof alertsForToken>> = null;
  if (token) {
    try { found = await alertsForToken((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", token); } catch { /* shown as an invalid link */ }
  }
  const message = token && !found ? STATUS["invalid-link"] : status ? STATUS[status] : null;
  const checkInbox = status === "check-email" || status === "active";
  return <EmailPage>
    {found ? <ManageAlerts token={token!} alert={found.alert} alerts={found.alerts} done={done ? DONE[done] : undefined} />
      : <section className={card}>
        {checkInbox && <DoneIcon mail={status === "check-email"} />}
        <h1 className="mb-2 text-[28px] tracking-[-0.03em]">{message?.title || "New UGC jobs by email"}</h1>
        <p className="mb-6 text-[15px] text-warm-gray-600">{message?.body || "Search or filter the job board, then use the sign-up under the results to get matching jobs daily or weekly."}</p>
        <a href="/jobs#jobs" className={secondary}>Browse UGC Jobs</a>
      </section>}
  </EmailPage>;
}

function ManageAlerts({ token, alert, alerts, done }: { token: string; alert: Alert; alerts: Alert[]; done?: string }) {
  const pending = !alert.confirmed_at && !alert.unsubscribed_at;
  return <section className={card}>
    <h1 className="mb-1 text-[28px] tracking-[-0.03em]">{pending ? "Confirm your job alert" : "Your job alerts"}</h1>
    <p className="mb-6 text-sm text-warm-gray-600">For <span className="[overflow-wrap:anywhere] font-mono">{alert.email}</span></p>
    {done && <p role="status" className="mb-6 rounded-[8px] bg-success-soft px-3 py-2 text-sm text-success">{done}</p>}
    {pending && <div className="mb-8 rounded-[8px] border border-field-line bg-warm-white p-5">
      <p className="mb-4 text-[15px] text-warm-gray-800">Send me <strong>{alert.frequency}</strong> emails about <strong>{describeAlert(alert)}</strong>, when a new job matches.</p>
      <Action token={token} action="confirm" primary>Confirm My Alert</Action>
    </div>}
    {alerts.length ? <ul className="divide-y divide-field-line border-y border-field-line">{alerts.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
      <span className="min-w-0"><span className="block text-[15px] font-medium text-warm-gray-900 [overflow-wrap:anywhere]">{describeAlert(item)}</span>
        <span className="text-xs text-warm-gray-600">{item.confirmed_at ? `${item.frequency === "daily" ? "Daily" : "Weekly"} · ${item.sent_count} email${item.sent_count === 1 ? "" : "s"} sent` : "Waiting for confirmation"}</span></span>
      <span className="flex flex-wrap gap-1.5">
        {item.confirmed_at && <Action token={token} action={item.frequency === "daily" ? "weekly" : "daily"} id={item.id}>Switch to {item.frequency === "daily" ? "weekly" : "daily"}</Action>}
        <Action token={token} action="unsubscribe" id={item.id}>Unsubscribe</Action>
      </span>
    </li>)}</ul> : <p className="text-[15px] text-warm-gray-700">No active alerts for this address.</p>}
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <Action token={token} action="unsubscribe_all">Stop All Email From Us</Action>
      <span className="text-xs text-warm-gray-600">Job alerts and the Monday emails. Account emails still arrive.</span>
    </div>
    <p className="mt-8 flex flex-wrap gap-4 text-sm"><a href="/jobs#jobs" className="underline underline-offset-4">Browse UGC jobs</a><a href="/dashboard/settings#email" className="underline underline-offset-4">Email preferences</a></p>
  </section>;
}
