"use client";
import { useState, type FormEvent } from "react";
import { ReportDialog } from "./profile-portfolio";

const primary = "primary-action inline-flex min-h-11 items-center justify-center rounded-[8px] px-5 text-[15px] font-semibold disabled:opacity-50";
const ghost = "inline-flex min-h-11 items-center justify-center rounded-[8px] border border-field-line bg-surface px-5 text-[15px] font-semibold text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50";
const input = "mt-1 block h-11 w-full rounded-[8px] border border-field-line bg-surface px-3 text-[15px] text-warm-gray-900";

/** The brand's answer (design "Confirm a hire"): yes with an optional testimonial, or no. */
export function BrandConfirm({ token, creatorName, company, jobTitle, appliedOn, note, recipient, profileHref, initialAnswer, openReport }: {
  token: string; creatorName: string; company: string; jobTitle: string; appliedOn: string; note: string | null; recipient: string;
  profileHref: string | null; initialAnswer: "yes" | "no" | null; openReport: boolean;
}) {
  const first = creatorName.split(/\s+/)[0] || creatorName;
  const [step, setStep] = useState<"ask" | "details" | "confirmed" | "declined">(initialAnswer === "yes" ? "details" : "ask");
  const [testimonial, setTestimonial] = useState(""), [name, setName] = useState(""), [role, setRole] = useState(""), [showCompany, setShowCompany] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [reporting, setReporting] = useState(openReport);

  async function answer(body: Record<string, unknown>) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/job-board/collabs/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "We couldn’t save your answer. Please try again.");
      setStep(body.decision === "confirm" ? "confirmed" : "declined");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "We couldn’t save your answer. Please try again."); }
    finally { setBusy(false); }
  }
  const confirm = (event: FormEvent) => { event.preventDefault(); void answer({ decision: "confirm", testimonial, name, role, showCompany }); };

  const card = "rounded-[14px] border border-field-line bg-surface p-6 sm:p-8";
  return <>
    <section className={card} aria-live="polite">
      <div className="mb-5 flex items-center gap-3">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#FFE7A3] text-lg font-semibold text-[#7A3412]">{first.charAt(0).toUpperCase()}</span>
        <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-semibold text-warm-gray-900">{creatorName}</p>
          <p className="text-sm text-warm-gray-600">Applied {appliedOn} to <strong className="font-medium text-warm-gray-800">{jobTitle}</strong> · {company}</p></div>
      </div>
      {step === "ask" && <>
        <h1 className="mb-2 text-[26px] leading-tight tracking-[-0.025em]">Did you hire {first} for this job?</h1>
        <p className="mb-4 text-[15px] text-warm-gray-700">{first} asked us to check. If you say yes, this job shows on {first}’s profile as verified work. Nothing else is shared.</p>
        {note && <figure className="mb-5 rounded-[10px] bg-warm-white p-4"><blockquote className="text-[15px] text-warm-gray-800">“{note}”</blockquote><figcaption className="mt-1 text-xs text-warm-gray-600">Note from {first}</figcaption></figure>}
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setStep("details")} className={primary}>Yes, we hired {first}</button>
          <button type="button" disabled={busy} onClick={() => answer({ decision: "decline" })} className={ghost}>No, we didn’t</button></div>
      </>}
      {step === "details" && <form onSubmit={confirm}>
        <h1 className="mb-2 text-[26px] leading-tight tracking-[-0.025em]">Thanks. Anything to add?</h1>
        <p className="mb-4 text-[15px] text-warm-gray-700">Both are optional. {first} can hide this from their profile but can’t edit what you write.</p>
        <label className="block text-sm font-medium text-warm-gray-800">A few words about working with {first}
          <textarea value={testimonial} onChange={event => setTestimonial(event.target.value.slice(0, 280))} rows={3} className="mt-1 block w-full rounded-[8px] border border-field-line bg-surface px-3 py-2 text-[15px] font-normal" /></label>
        <p className="mt-1 text-right font-mono text-xs text-warm-gray-500">{testimonial.length} / 280</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-warm-gray-800">Your name<input value={name} onChange={event => setName(event.target.value)} maxLength={80} className={input} /></label>
          <label className="block text-sm font-medium text-warm-gray-800">Your role<input value={role} onChange={event => setRole(event.target.value)} maxLength={80} className={input} /></label>
        </div>
        <label className="mt-4 flex items-start gap-2.5 text-sm text-warm-gray-800"><input type="checkbox" checked={showCompany} onChange={event => setShowCompany(event.target.checked)} className="mt-0.5 size-4 accent-coral-dark" />
          <span>Show “{company}” on {first}’s profile<span className="block text-xs text-warm-gray-600">Unchecked, it reads “A brand”.</span></span></label>
        {error && <p role="alert" className="mt-3 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-2"><button type="submit" disabled={busy} className={primary}>{busy ? "Saving…" : "Confirm hire"}</button>
          <button type="button" onClick={() => setStep("ask")} className={ghost}>Back</button></div>
      </form>}
      {step === "confirmed" && <>
        <h1 className="mb-2 text-[26px] leading-tight tracking-[-0.025em]">Confirmed. Thank you.</h1>
        <p className="mb-5 text-[15px] text-warm-gray-700">The job now shows as verified on {first}’s profile. This link no longer works.</p>
        <div className="flex flex-wrap gap-2">{profileHref && <a href={profileHref} className={ghost}>See {first}’s profile</a>}<a href="/post-job" className={primary}>Post your next job free</a></div>
      </>}
      {step === "declined" && <>
        <h1 className="mb-2 text-[26px] leading-tight tracking-[-0.025em]">Got it. Nothing is added.</h1>
        <p className="text-[15px] text-warm-gray-700">We’ll let {first} know the hire wasn’t confirmed. It never shows on their profile. Answered by mistake? Reply to the email we sent you.</p>
      </>}
      {step === "ask" && error && <p role="alert" className="mt-3 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
    </section>
    <p className="px-1 text-xs text-warm-gray-600">Sent because <span className="[overflow-wrap:anywhere]">{recipient}</span> received {first}’s application through ugc.community. Don’t know this creator?{" "}
      <button type="button" onClick={() => setReporting(true)} className="underline underline-offset-4">Report it</button></p>
    {reporting && <ReportDialog subjectType="collab_request" subjectId={token} heading="Report this request" context={`${creatorName} asked ${company} to confirm a hire`} onClose={() => setReporting(false)} />}
  </>;
}
