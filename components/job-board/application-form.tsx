"use client";
import { track } from "@/lib/analytics/client";
import { useEffect, useState, type FormEvent } from "react";
import type { CreatorProfile } from "@/lib/job-board/profiles";
import { applicationSubject } from "@/lib/job-board/apply-state";
import { ApplyOutcome, Spinner, applyCard, primaryButton, secondaryButton } from "./apply-panels";

const MAX_MESSAGE = 3000;

/** Quick apply in two steps, Write then Review and send (redesign canvas: QuickApply, QuickApplyMobile). */
export function ApplicationForm({ jobId, company, jobTitle, email, profile, savedMessage, retry }: { jobId: string; company: string; jobTitle: string; email: string; profile: CreatorProfile; savedMessage?: string; retry?: boolean }) {
  const [message, setMessage] = useState(savedMessage || ""), [consent, setConsent] = useState(false);
  const [review, setReview] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [outcome, setOutcome] = useState<"sent" | "retry" | "uncertain" | null>(retry ? "retry" : null);
  // A saved application is an immutable snapshot: its message can't be edited, only sent.
  const locked = savedMessage !== undefined;
  // The pitch survives a trip to the profile editor and back, for this tab only, until it is sent.
  const draftKey = `ugc.apply.draft.${jobId}`;
  useEffect(() => {
    if (locked) return;
    const draft = sessionStorage.getItem(draftKey);
    if (draft) setMessage(draft);
  }, [draftKey, locked]);
  useEffect(() => {
    if (locked) return;
    if (message) sessionStorage.setItem(draftKey, message); else sessionStorage.removeItem(draftKey);
  }, [draftKey, locked, message]);

  async function send() {
    setBusy(true); setError("");
    try {
      // Retrying resends the saved snapshot the creator already consented to share with this employer.
      const response = await fetch(`/api/job-board/applications/${jobId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, consent: true }) });
      const result = await response.json().catch(() => ({}));
      if (response.ok) { sessionStorage.removeItem(draftKey); setOutcome("sent"); window.scrollTo({ top: 0 }); return; }
      if (result.retryable === true) { setOutcome("retry"); window.scrollTo({ top: 0 }); if (outcome === "retry") setError("The email provider turned it down again. Try again in a few minutes."); return; }
      // A 4xx is a confirmed rejection, so nothing was sent; anything else may have been.
      if (response.status < 500) { setError(result.error || "Could not send application. Nothing was sent; please try again."); return; }
      setOutcome("uncertain"); window.scrollTo({ top: 0 });
    } catch { setOutcome("uncertain"); window.scrollTo({ top: 0 }); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review) { track("application_preview", { form: "application", jobId }); setReview(true); window.scrollTo({ top: 0 }); return; }
    if (consent && !busy) void send();
  }

  if (outcome) return <ApplyOutcome kind={outcome} company={company} email={email} onRetry={send} busy={busy} error={error} />;

  const links = [["Instagram", profile.instagram], ["TikTok", profile.tiktok], ["YouTube", profile.youtube], ["Portfolio", profile.portfolio]].filter(([, url]) => url).map(([label]) => label);
  return <form onSubmit={submit} className="min-w-0">
    <ol aria-label="Steps" className="mb-5 flex gap-2 text-[13px]">
      <li aria-current={review ? undefined : "step"} className={`flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 ${review ? "border border-field-line bg-surface text-warm-gray-600" : "bg-gradient-to-r from-butter to-glow-peach font-semibold text-ember-deep"}`}><span className={`flex size-5 items-center justify-center rounded-full text-[11px] tabular-nums ${review ? "bg-success-soft text-success" : "bg-surface"}`}>{review ? "✓" : "1"}</span>Write</li>
      <li aria-current={review ? "step" : undefined} className={`flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 ${review ? "bg-gradient-to-r from-butter to-glow-peach font-semibold text-ember-deep" : "border border-field-line bg-surface text-warm-gray-600"}`}><span className="flex size-5 items-center justify-center rounded-full bg-surface text-[11px] tabular-nums">2</span>Review and send</li>
    </ol>
    <h1 className="mb-1.5 font-[family-name:var(--font-body)] text-[28px] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[32px]">{review ? "Review your application" : "Apply with your profile"}</h1>
    <p className="mb-6 text-[15px] text-warm-gray-600">To {company} for <strong className="font-semibold text-warm-gray-900">{jobTitle}</strong>.{review && " This is exactly what they’ll receive."}</p>

    <section className={`${applyCard} overflow-hidden`}>
      {review && <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 gap-y-1.5 border-b border-field-line bg-warm-white px-5 py-4 text-[13px] sm:px-[22px]">
        <span className="text-warm-gray-600">To</span><span>{company} (address hidden)</span>
        <span className="text-warm-gray-600">Reply-to</span><span className="[overflow-wrap:anywhere] tabular-nums">{email}</span>
        <span className="text-warm-gray-600">Subject</span><span className="break-words">{applicationSubject(jobTitle, profile.name)}</span>
      </div>}
      <div className="p-5 sm:p-[22px]">
        {review ? <><h2 className="mb-2 font-[family-name:var(--font-body)] text-sm font-semibold">Your message</h2><p className="whitespace-pre-wrap break-words rounded-[8px] border border-field-line px-4 py-3 text-base leading-relaxed">{message}</p></>
          : <label className="block"><span className="mb-1.5 block text-sm font-medium">Why are you a good fit? Include anything the brief asks for.</span>
            <textarea required minLength={20} maxLength={MAX_MESSAGE} rows={6} value={message} readOnly={locked} onChange={e => setMessage(e.target.value)} placeholder="Past work, your audience, turnaround…" className="block w-full resize-y rounded-[6px] border border-field-line bg-surface px-3 py-2.5 text-base leading-normal placeholder:text-warm-gray-500 focus:border-coral-dark focus:outline-none focus:ring-2 focus:ring-coral/30 read-only:bg-tint" />
            <span className="mt-1.5 block text-right text-xs tabular-nums text-warm-gray-600">{message.length.toLocaleString("en-US")} / {MAX_MESSAGE.toLocaleString("en-US")}</span></label>}
        {locked && !review && <p className="mt-2 text-sm text-warm-gray-600">This application was saved earlier, so its message can’t be changed.</p>}

        <h2 className="mb-2.5 mt-5 font-[family-name:var(--font-body)] text-sm font-semibold">Your profile, attached</h2>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-5 gap-y-3 rounded-[10px] border border-field-line px-4 py-3.5 [overflow-wrap:anywhere]">
          {[["Name", profile.name], ["Headline", profile.headline], ["Niches", profile.niches], ["Links", links.join(", ")]].filter(([, value]) => value).map(([term, value]) => <div key={term}><dt className="text-xs text-warm-gray-600">{term}</dt><dd className="mt-0.5 text-sm">{value}</dd></div>)}
        </dl>
        {!locked && <a href={`/apply-profile?job=${jobId}`} className="inline-flex min-h-11 items-center text-sm text-rose-deep underline underline-offset-4">Edit your saved profile</a>}
      </div>

      <div className="border-t border-field-line px-5 py-4 sm:px-[22px]">
        {review && <label className="mb-4 flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-px size-[18px] shrink-0 accent-coral-dark" />I want ugc.community to email my profile, message, and email address to this employer for this job.</label>}
        {error && <p role="alert" className="mb-3 text-[13px] text-error">{error}</p>}
        <div className="flex flex-wrap justify-between gap-2">
          {review ? <>
            <button type="button" disabled={busy} onClick={() => { setReview(false); setError(""); }} className={secondaryButton}>Back</button>
            <button type="submit" disabled={!consent || busy} aria-busy={busy} className={`${primaryButton} max-sm:flex-1 ${busy ? "cursor-progress" : ""}`}>{busy ? <><Spinner />Sending…</> : error ? "Try again" : "Send application"}</button>
          </> : <button type="submit" className={`${primaryButton} ml-auto max-sm:flex-1`}>Continue to review</button>}
        </div>
      </div>
    </section>
  </form>;
}
