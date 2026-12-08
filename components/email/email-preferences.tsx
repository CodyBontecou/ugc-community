"use client";
import { useEffect, useState } from "react";
import type { EmailList } from "@/lib/email-list/lists";
import { loadPreferences, savePreference } from "./account-opt-in";

type AccountAlert = { id: string; label: string; frequency: "daily" | "weekly"; confirmed: boolean };
async function changeAlert(alert: string, action: "unsubscribe" | "daily" | "weekly") {
  const response = await fetch("/api/email/preferences", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ alert, action }) });
  const body = await response.json().catch(() => ({})) as { alerts?: AccountAlert[]; error?: string };
  if (!response.ok || !body.alerts) throw new Error(body.error || "We couldn’t save that just now. Try again in a moment.");
  return body.alerts;
}
const small = "inline-flex h-8 items-center rounded-[6px] border border-field-line bg-surface px-2.5 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-60";

const ROWS: { list: EmailList; name: string; note: string }[] = [
  { list: "jobs", name: "Monday jobs", note: "New reviewed jobs every Monday, plus a monthly what’s new" },
  { list: "creators", name: "Creators open to work", note: "For brands: who’s available this week, plus a monthly what’s new" },
];
type Status = "pending" | "subscribed" | "unsubscribed" | null;

/** Settings › Email preferences (redesign canvas: EmailCapture). A pending sign-up shows as on, waiting for its link. */
export function EmailPreferences() {
  const [email, setEmail] = useState("");
  const [lists, setLists] = useState<Record<EmailList, Status> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AccountAlert[]>([]);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => { void loadPreferences().then(prefs => { if (prefs?.signedIn) { setEmail(prefs.email); setLists(prefs.lists); setAlerts((prefs as { alerts?: AccountAlert[] }).alerts || []); } }); }, []);
  const toggle = async (list: EmailList, on: boolean) => {
    setBusy(list); setMessage(null);
    try {
      const result = await savePreference(list, on, "settings");
      setLists(result.lists);
      setMessage({ text: result.state === "check-inbox" ? `Check your inbox: we sent a confirmation link to ${email}.` : on ? "Saved. You’re on the list." : "Saved. You won’t get that email any more." });
    } catch (cause) { setMessage({ text: cause instanceof Error ? cause.message : String(cause), error: true }); }
    finally { setBusy(null); }
  };
  const alertAction = async (alert: AccountAlert, action: "unsubscribe" | "daily" | "weekly") => {
    setBusy(alert.id); setMessage(null);
    try {
      setAlerts(await changeAlert(alert.id, action));
      setMessage({ text: action === "unsubscribe" ? "Saved. That alert is off." : `Saved. You’ll get that alert ${action}.` });
    } catch (cause) { setMessage({ text: cause instanceof Error ? cause.message : String(cause), error: true }); }
    finally { setBusy(null); }
  };
  return <section id="email" aria-labelledby="email-preferences" className="scroll-mt-24 overflow-hidden rounded-[12px] border border-field-line bg-surface">
    <div className="border-b border-field-line px-5 py-4 sm:px-6">
      <h3 id="email-preferences" className="font-medium text-warm-gray-900">Email preferences</h3>
      {email && <p className="mt-0.5 text-[13px] text-warm-gray-600">Sent to <span className="[overflow-wrap:anywhere] font-mono">{email}</span></p>}
    </div>
    {!lists ? <p className="px-5 py-4 text-sm text-warm-gray-600 sm:px-6">Loading…</p> : ROWS.map(row => {
      const on = lists[row.list] === "subscribed" || lists[row.list] === "pending";
      return <label key={row.list} className="flex cursor-pointer items-center justify-between gap-4 border-b border-field-line px-5 py-4 sm:px-6">
        <span><span className="block text-sm font-medium text-warm-gray-900">{row.name}</span><span className="block text-[13px] text-warm-gray-600">{lists[row.list] === "pending" ? "Waiting for you to confirm by email" : row.note}</span></span>
        <input type="checkbox" role="switch" checked={on} disabled={busy !== null} aria-busy={busy === row.list} onChange={event => void toggle(row.list, event.target.checked)}
          className="relative h-[26px] w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-field-line-strong transition-colors after:absolute after:left-[3px] after:top-[3px] after:size-5 after:rounded-full after:bg-surface after:shadow after:transition-[left] checked:sunset-fill checked:after:left-[21px] disabled:opacity-60 motion-reduce:transition-none motion-reduce:after:transition-none" />
      </label>;
    })}
    {alerts.length > 0 && <div className="border-b border-field-line px-5 py-4 sm:px-6">
      <p className="text-sm font-medium text-warm-gray-900">Job alerts</p>
      <p className="mb-3 text-[13px] text-warm-gray-600">Saved searches, sent when a new job matches. <a href="/jobs#alerts" className="underline underline-offset-2">Add one from the job board</a>.</p>
      <ul className="divide-y divide-field-line rounded-[8px] border border-field-line">{alerts.map(alert => <li key={alert.id} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
        <span className="min-w-0"><span className="block text-sm text-warm-gray-900 [overflow-wrap:anywhere]">{alert.label}</span><span className="text-xs text-warm-gray-600">{alert.confirmed ? alert.frequency === "daily" ? "Daily" : "Weekly" : "Waiting for you to confirm by email"}</span></span>
        <span className="flex gap-1.5">
          {alert.confirmed && <button type="button" className={small} disabled={busy !== null} onClick={() => void alertAction(alert, alert.frequency === "daily" ? "weekly" : "daily")}>Switch to {alert.frequency === "daily" ? "weekly" : "daily"}</button>}
          <button type="button" className={small} disabled={busy !== null} aria-label={`Stop the alert for ${alert.label}`} onClick={() => void alertAction(alert, "unsubscribe")}>Stop</button>
        </span>
      </li>)}</ul>
    </div>}
    {message && <p role={message.error ? "alert" : "status"} className={`px-5 py-3 text-sm sm:px-6 ${message.error ? "text-error" : "text-warm-gray-700"}`}>{message.text}</p>}
    <p className="bg-warm-white px-5 py-3.5 text-[13px] text-warm-gray-600 sm:px-6">Sign-in links and application receipts always send.</p>
  </section>;
}
