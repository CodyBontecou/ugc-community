"use client";
import { Check } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Spinner } from "./apply-panels";

const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50";
const box = "rounded-[8px] border border-field-line bg-warm-gray-100 px-4 py-3 text-[13px] text-warm-gray-700 dark:bg-warm-white";
/** Tells every box on the page that an address was confirmed: the form can use the same one twice. */
const CONFIRMED = "ugc:listing-email-confirmed";
type Reply = { status: number; confirmed?: boolean; takesMail?: boolean; live?: boolean; emails?: string[]; error?: string };

async function call(body: Record<string, string>): Promise<Reply> {
  try {
    const response = await fetch("/api/job-board/listing-emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ...await response.json().catch(() => ({})), status: response.status };
  } catch { return { status: 0, error: "We couldn’t reach the server. Please try again." }; }
}

/**
 * Proves an address on a listing receives mail (lib/job-board/listing-emails.ts). Shows nothing for an address that is
 * already proven, like the account's own. Never blocks the form: an unconfirmed listing just waits to go live.
 * `sent`: a code already went out, so start at entering it.
 */
export function ConfirmEmail({ email: raw, onUseAccount, sent: alreadySent = false }: { email: string; onUseAccount?: () => void; sent?: boolean }) {
  const email = raw.trim().toLowerCase(), id = useId();
  const [checked, setChecked] = useState<{ email: string; state: "confirmed" | "just-confirmed" | "live" | "open" | "bad-domain" }>();
  const [sentTo, setSentTo] = useState(alreadySent ? email : ""), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // Ask once typing pauses. An address that isn't complete yet is the field's own problem to report.
  useEffect(() => {
    setError(""); setCode("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return;
    let current = true;
    const timer = setTimeout(async () => {
      const result = await call({ action: "check", email });
      if (current && result.status === 200) setChecked({ email, state: result.confirmed ? "confirmed" : result.takesMail === false ? "bad-domain" : "open" });
    }, 600);
    const confirmed = (event: Event) => { if ((event as CustomEvent<string>).detail === email) setChecked({ email, state: "just-confirmed" }); };
    window.addEventListener(CONFIRMED, confirmed);
    return () => { current = false; clearTimeout(timer); window.removeEventListener(CONFIRMED, confirmed); };
  }, [email]);

  async function send() {
    setBusy(true); setError("");
    const result = await call({ action: "send", email });
    setBusy(false);
    if (result.confirmed) { setChecked({ email, state: "just-confirmed" }); return; }
    if (result.status === 200) { setSentTo(email); setCode(""); } else setError(result.error || "We couldn’t send the code. Please try again.");
  }
  async function confirm() {
    setBusy(true); setError("");
    const result = await call({ action: "confirm", email, code });
    setBusy(false);
    if (result.status !== 200) { setError(result.error || "We couldn’t check the code. Please try again."); return; }
    window.dispatchEvent(new CustomEvent(CONFIRMED, { detail: email }));
    setChecked({ email, state: result.live ? "live" : "just-confirmed" });
  }

  if (checked?.email !== email || checked.state === "confirmed") return null;
  if (checked.state === "just-confirmed" || checked.state === "live") return <p role="status" className="mt-2 flex items-center gap-1.5 text-[13px] text-success"><Check size={14} aria-hidden="true" className="shrink-0" /><span className="[overflow-wrap:anywhere]">{email} is confirmed.{checked.state === "live" && " Your listing is live."}</span></p>;
  const useAccount = onUseAccount && <button type="button" onClick={onUseAccount} className={button}>Use my account email</button>;
  if (checked.state === "bad-domain") return <div role="alert" className={`mt-2 ${box}`}>
    <p className="[overflow-wrap:anywhere]"><strong className="font-semibold text-warm-gray-900">{email.split("@").pop()}</strong> can’t receive email. Check the address for a typo.</p>{useAccount && <div className="mt-2.5">{useAccount}</div>}
  </div>;
  const waiting = sentTo === email;
  return <div data-testid="confirm-email" className={`mt-2 ${box}`}>
    {waiting ? <>
      <label htmlFor={id} className="block [overflow-wrap:anywhere]">Enter the 6-digit code we sent to <strong className="font-semibold text-warm-gray-900">{email}</strong>, or press the button in that email.</label>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <input id={id} value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
          onChange={event => { event.stopPropagation(); setCode(event.target.value); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); if (code.trim() && !busy) void confirm(); } }}
          className="h-10 w-[120px] rounded-[6px] border border-field-line bg-surface px-3 font-mono text-base tracking-[0.12em] text-warm-gray-900 placeholder:text-warm-gray-500" />
        <button type="button" onClick={confirm} disabled={busy || !code.trim()} className={button}>{busy && <Spinner />}Confirm</button>
        <button type="button" onClick={send} disabled={busy} className={button}>Send a new code</button>
        {useAccount}
      </div>
    </> : <>
      <p>Check that this address gets your mail. You can submit without it, but the listing goes live only once it’s confirmed.</p>
      <div className="mt-2.5 flex flex-wrap gap-2"><button type="button" onClick={send} disabled={busy} className={button}>{busy && <Spinner />}Email me a code</button>{useAccount}</div>
    </>}
    {error && <p id={`${id}-error`} role="alert" className="mt-2 text-error">{error}</p>}
  </div>;
}

/** After submitting, and on the brand's postings: every address its waiting listings still need confirmed. */
export function UnconfirmedEmails({ className = "" }: { className?: string }) {
  const [emails, setEmails] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    void call({ action: "pending" }).then(result => { if (current && result.emails) setEmails(result.emails); });
    return () => { current = false; };
  }, []);
  if (!emails.length) return null;
  return <section aria-label="Confirm your email address" className={`rounded-[12px] border border-field-line bg-surface px-[22px] py-5 ${className}`}>
    <h3 className="mb-1 text-[17px] font-semibold">One step before you go live</h3>
    <p className="text-sm text-warm-gray-600">Confirm that {emails.length === 1 ? "this address gets" : "these addresses get"} your mail. If it’s wrong, edit the listing and change it.</p>
    {emails.map(email => <ConfirmEmail key={email} email={email} sent />)}
  </section>;
}
