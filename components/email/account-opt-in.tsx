"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { EmailList, EmailSource } from "@/lib/email-list/lists";

type Lists = Record<EmailList, "pending" | "subscribed" | "unsubscribed" | null>;
type Preferences = { signedIn: false } | { signedIn: true; email: string; emailVerified: boolean; lists: Lists };

export async function loadPreferences(): Promise<Preferences | null> {
  try {
    const response = await fetch("/api/email/preferences", { credentials: "same-origin", cache: "no-store" });
    return response.ok ? await response.json() as Preferences : null;
  } catch { return null; }
}
export async function savePreference(list: EmailList, on: boolean, source: EmailSource) {
  const response = await fetch("/api/email/preferences", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list, on, source }) });
  const body = await response.json().catch(() => ({})) as { lists?: Lists; state?: string; error?: string };
  if (!response.ok || !body.lists) throw new Error(body.error || "We couldn’t save that just now. Try again in a moment.");
  return body as { lists: Lists; state: string };
}

const COPY: Record<EmailList, { title: string; body: (email: string) => ReactNode; button: string; done: string }> = {
  jobs: {
    title: "Want the next one like this?",
    body: email => <>We’ll email new reviewed jobs to <span className="[overflow-wrap:anywhere] font-mono text-[13px]">{email}</span> every Monday, plus a short monthly what’s new.</>,
    button: "Email Me New Jobs",
    done: "You’re on the list. Your first email arrives Monday morning.",
  },
  creators: {
    title: "Creators open to work, every Monday",
    body: () => "A short list of creators who marked themselves available that week, with links to their profiles, plus a short monthly what’s new. Sent to the email on your account.",
    button: "Send Me the List",
    done: "You’re on the list for the first one.",
  },
};

/**
 * One-click opt-in for a signed-in account (redesign canvas: ApplyOutcomes "Sent", PostJobSubmit). Shows nothing
 * while loading, when signed out, or when the account already gets this list.
 */
export function AccountOptIn({ list, source, framed = false }: { list: EmailList; source: EmailSource; framed?: boolean }) {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "done" | "check-inbox">("idle");
  const [error, setError] = useState("");
  useEffect(() => { void loadPreferences().then(setPrefs); }, []);
  if (!prefs?.signedIn || (state === "idle" && prefs.lists[list] === "subscribed")) return null;
  const copy = COPY[list];
  const turnOn = async () => {
    setState("busy"); setError("");
    try { const result = await savePreference(list, true, source); setState(result.state === "check-inbox" ? "check-inbox" : "done"); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); setState("idle"); }
  };
  const body = state === "done" || state === "check-inbox"
    ? <p role="status" className="text-sm text-warm-gray-700">{state === "done" ? copy.done : <>Check your inbox: we sent a confirmation link to <span className="[overflow-wrap:anywhere] font-mono text-[13px]">{prefs.email}</span>.</>}</p>
    : <>
      <p className="mb-1 text-[15px] font-semibold text-warm-gray-900">{copy.title}</p>
      <p className="mb-3 text-sm text-warm-gray-600">{copy.body(prefs.email)}</p>
      {error && <p role="alert" className="mb-3 rounded-[8px] bg-error-soft px-3 py-2 text-sm text-error">{error}</p>}
      <button type="button" onClick={turnOn} disabled={state === "busy"} className="inline-flex min-h-11 w-full items-center justify-center rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:border-field-line-strong hover:bg-tint disabled:cursor-progress disabled:opacity-70 sm:max-w-sm">{state === "busy" ? "Saving…" : copy.button}</button>
      <p className="mt-2 text-xs text-warm-gray-600">Change it any time in <a href="/dashboard/settings#email" className="underline underline-offset-2">Email preferences</a>.</p>
    </>;
  return framed
    ? <div className="rounded-[12px] border border-field-line bg-surface px-[22px] py-5">{body}</div>
    : <div className="mt-6 border-t border-field-line pt-5">{body}</div>;
}
