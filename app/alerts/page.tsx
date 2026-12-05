import type { Metadata } from "next";
import { BellRing } from "lucide-react";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
import { boardBindings } from "@/lib/job-board/access";
import { alertsForToken, describeAlert, type Alert } from "@/lib/job-board/alerts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Job alerts — ugc.community", robots: { index: false, follow: false } };

const STATUS: Record<string, { title: string; body: string }> = {
  "check-email": { title: "Check your inbox", body: "We sent you an email. Confirm your alert from it and we’ll start sending new jobs that match." },
  active: { title: "Your alert is on", body: "You’re signed in with that address, so there’s nothing to confirm. New matching jobs will arrive by email." },
  invalid: { title: "That alert couldn’t be saved", body: "Check the email address and try again from the job board." },
  busy: { title: "Try again in a minute", body: "We couldn’t save your alert just now. Please try again shortly." },
  "invalid-link": { title: "This link doesn’t work", body: "It may be incomplete. Open the latest alert email we sent and use its link." },
};
const DONE: Record<string, string> = {
  confirm: "Confirmed. New matching jobs will arrive by email.", unsubscribe: "Unsubscribed from that alert.",
  unsubscribe_all: "Unsubscribed from every alert for this address.", daily: "You’ll get that alert daily.", weekly: "You’ll get that alert weekly.",
};

const button = "inline-flex min-h-10 items-center rounded-full border-[1.5px] border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-800 hover:bg-peach-100";

function Action({ token, action, id, children, primary }: { token: string; action: string; id?: string; children: React.ReactNode; primary?: boolean }) {
  return <form method="post" action="/api/job-board/alerts/manage" className="inline">
    <input type="hidden" name="token" value={token} /><input type="hidden" name="action" value={action} />{id && <input type="hidden" name="id" value={id} />}
    <button className={primary ? "primary-action inline-flex min-h-11 items-center rounded-full px-6 font-semibold" : button}>{children}</button>
  </form>;
}

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ token?: string; status?: string; done?: string }> }) {
  const { token, status, done } = await searchParams;
  let found: Awaited<ReturnType<typeof alertsForToken>> = null;
  if (token) {
    try { found = await alertsForToken((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", token); } catch { /* shown as an invalid link */ }
  }
  const message = token && !found ? STATUS["invalid-link"] : status ? STATUS[status] : null;
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><Navbar />
    <main className="container relative z-[1] max-w-2xl pb-20 pt-28 sm:pt-36">
      <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-peach-300/70 bg-surface/80 px-3.5 py-1.5 text-xs font-medium text-warm-gray-600"><BellRing size={14} aria-hidden="true" />Job alerts</p>
      {found ? <ManageAlerts token={token!} alert={found.alert} alerts={found.alerts} done={done ? DONE[done] : undefined} />
        : <section className="rounded-[28px] border border-peach-200 bg-surface p-7 shadow-warm sm:p-10">
          <h1 className="mb-3 text-[clamp(2rem,5vw,3rem)] leading-tight">{message?.title || "New UGC jobs by email"}</h1>
          <p className="text-warm-gray-700">{message?.body || "Search or filter the job board, then choose “Email me new jobs” to get matching listings daily or weekly."}</p>
          <a href="/jobs#jobs" className="mt-6 inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">Browse UGC jobs</a>
        </section>}
    </main><Footer /></div>;
}

function ManageAlerts({ token, alert, alerts, done }: { token: string; alert: Alert; alerts: Alert[]; done?: string }) {
  const pending = !alert.confirmed_at && !alert.unsubscribed_at;
  return <section className="rounded-[28px] border border-peach-200 bg-surface p-7 shadow-warm sm:p-10">
    <h1 className="mb-2 text-[clamp(2rem,5vw,3rem)] leading-tight">{pending ? "Confirm your job alert" : "Your job alerts"}</h1>
    <p className="mb-6 break-words text-sm text-warm-gray-600">For {alert.email}</p>
    {done && <p role="status" className="mb-6 rounded-2xl bg-peach-100 px-4 py-3 text-sm text-warm-gray-800">{done}</p>}
    {pending && <div className="mb-8 rounded-2xl bg-gradient-to-r from-glow-sun to-glow-peach p-5">
      <p className="mb-4 text-warm-gray-800">Send me <strong>{alert.frequency}</strong> emails about <strong>{describeAlert(alert)}</strong>.</p>
      <Action token={token} action="confirm" primary>Confirm my alert</Action>
    </div>}
    {alerts.length ? <ul className="divide-y divide-peach-100 border-y border-peach-100">{alerts.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
      <span className="min-w-0"><span className="block font-semibold text-warm-gray-900">{describeAlert(item)}</span>
        <span className="text-xs text-warm-gray-600">{item.confirmed_at ? `${item.frequency === "daily" ? "Daily" : "Weekly"} · ${item.sent_count} email${item.sent_count === 1 ? "" : "s"} sent` : "Waiting for confirmation"}</span></span>
      <span className="flex flex-wrap gap-2">
        {item.confirmed_at && <Action token={token} action={item.frequency === "daily" ? "weekly" : "daily"} id={item.id}>Switch to {item.frequency === "daily" ? "weekly" : "daily"}</Action>}
        <Action token={token} action="unsubscribe" id={item.id}>Unsubscribe</Action>
      </span>
    </li>)}</ul> : <p className="text-warm-gray-700">No active alerts for this address.</p>}
    {alerts.length > 1 && <div className="mt-6"><Action token={token} action="unsubscribe_all">Unsubscribe from all</Action></div>}
    <a href="/jobs#jobs" className="mt-8 inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">Browse UGC jobs</a>
  </section>;
}
