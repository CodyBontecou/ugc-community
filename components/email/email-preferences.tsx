"use client";
import { useEffect, useState } from "react";
import type { EmailList } from "@/lib/email-list/lists";
import { loadPreferences, savePreference } from "./account-opt-in";

const ROWS: { list: EmailList; name: string; note: string }[] = [
  { list: "jobs", name: "Monday jobs", note: "New reviewed jobs, once a week" },
  { list: "creators", name: "Creators open to work", note: "For brands: who’s available this week" },
];
type Status = "pending" | "subscribed" | "unsubscribed" | null;

/** Settings › Email preferences (redesign canvas: EmailCapture). A pending sign-up shows as on, waiting for its link. */
export function EmailPreferences() {
  const [email, setEmail] = useState("");
  const [lists, setLists] = useState<Record<EmailList, Status> | null>(null);
  const [busy, setBusy] = useState<EmailList | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  useEffect(() => { void loadPreferences().then(prefs => { if (prefs?.signedIn) { setEmail(prefs.email); setLists(prefs.lists); } }); }, []);
  const toggle = async (list: EmailList, on: boolean) => {
    setBusy(list); setMessage(null);
    try {
      const result = await savePreference(list, on, "settings");
      setLists(result.lists);
      setMessage({ text: result.state === "check-inbox" ? `Check your inbox: we sent a confirmation link to ${email}.` : on ? "Saved. You’re on the list." : "Saved. You won’t get that email any more." });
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
          className="relative h-[26px] w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-field-line-strong transition-colors after:absolute after:left-[3px] after:top-[3px] after:size-5 after:rounded-full after:bg-white after:shadow after:transition-[left] checked:bg-[linear-gradient(120deg,#FFC65C,#FF6B95)] checked:after:left-[21px] disabled:opacity-60 motion-reduce:transition-none motion-reduce:after:transition-none" />
      </label>;
    })}
    {message && <p role={message.error ? "alert" : "status"} className={`px-5 py-3 text-sm sm:px-6 ${message.error ? "text-error" : "text-warm-gray-700"}`}>{message.text}</p>}
    <p className="bg-warm-white px-5 py-3.5 text-[13px] text-warm-gray-600 sm:px-6">Sign-in links and application receipts always send.</p>
  </section>;
}
