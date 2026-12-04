"use client";
import { track } from "@/lib/analytics/client";
import { useState, type FormEvent } from "react";
import { CreatorProfileView } from "./creator-profile-view";
import type { CreatorProfile } from "@/lib/job-board/profiles";
export function ApplicationForm({ jobId, company, recipient, email, profile, existing }: { jobId: string; company: string; recipient: string; email: string; profile: CreatorProfile; existing: { status: string; message: string; retryable: boolean } | null }) {
  const [message, setMessage] = useState(existing?.message || ""), [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState(false), [busy, setBusy] = useState(false), [sent, setSent] = useState(existing?.status === "sent"), [error, setError] = useState(""), [uncertain, setUncertain] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preview) { track("application_preview", { form: "application", jobId }); setPreview(true); return; }
    setBusy(true); setError("");
    let confirmedRejection = false;
    try {
      const response = await fetch(`/api/job-board/applications/${jobId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, consent }) });
      const result = await response.json();
      if (!response.ok) { confirmedRejection = response.status < 500 || result.retryable === true; throw new Error(result.error || "Could not send application"); }
      setSent(true);
    } catch (error) { if (!confirmedRejection) setUncertain(true); setError(error instanceof Error ? error.message : "Could not send application"); }
    finally { setBusy(false); }
  }
  if (sent) return <div role="status" className="space-y-4 rounded-[28px] border border-peach-200 bg-white p-7 shadow-warm"><span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-gradient-to-br from-sun via-coral-dark to-rose text-2xl text-white">✓</span><h2 className="text-3xl leading-tight">Your application was sent</h2><p>The email provider accepted your application for {company}. This does not confirm inbox delivery or an employer response. Replies go to {email}.</p><a href="/apply-profile" className="inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">View application history</a></div>;
  if (uncertain || (existing && existing.status !== "pending" && !existing.retryable)) return <div className="space-y-5"><div role="status" className="space-y-4 rounded-[28px] border border-peach-200 bg-white p-7"><h2 className="text-2xl">Your send status needs checking</h2><p>We are preserving your original application and will not send it again while its status is uncertain. Contact <a className="underline" href="mailto:cody@isolated.tech">cody@isolated.tech</a> to check it.</p><p className="whitespace-pre-wrap">{existing?.message || message}</p></div><CreatorProfileView profile={profile} /></div>;
  return <form onSubmit={submit} className="space-y-6">
    <div className="space-y-4 rounded-[28px] border border-peach-200 bg-white p-6 shadow-warm"><h2 className="text-[2rem] leading-tight">{preview ? "Review your application" : "Quick apply"}</h2><p className="break-words rounded-2xl bg-peach-100/70 px-4 py-3 text-sm text-warm-gray-700">To: {company} · {recipient}<br />Replies to: {email}</p>
      {existing && <p className="text-sm">A saved application is awaiting send confirmation. Its original profile and message are shown below. Only a confirmed rejection can be retried; contact support if the send status is uncertain.</p>}
      {preview ? <p className="whitespace-pre-wrap break-words">{message}</p> : <label className="block text-sm font-semibold text-warm-gray-800">Why are you a good fit? Include anything the brief asks for.<textarea required minLength={20} maxLength={3000} rows={6} value={message} readOnly={Boolean(existing)} onChange={e => setMessage(e.target.value)} placeholder="Past work, your audience, turnaround…" className="mt-2 block w-full rounded-2xl border-[1.5px] border-[#EFE2DB] bg-[#FFFCFB] px-4 py-3.5 text-base font-normal placeholder:text-warm-gray-400 focus:border-coral-dark focus:bg-white focus:outline-none focus:ring-4 focus:ring-coral/25" /><span className="mt-1.5 block text-right text-[13px] font-normal tabular-nums text-warm-gray-600">{message.length.toLocaleString()} / 3,000</span></label>}
      {!existing && <a href={`/apply-profile?job=${jobId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-clay underline-offset-4 hover:underline">Edit your saved profile</a>}
    </div>
    <CreatorProfileView profile={profile} />
    <label className="flex items-start gap-3 rounded-2xl bg-[#FFF8F5] p-4 text-sm text-warm-gray-700"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-coral-dark" />I want ugc.community to email my profile, message, and email address to this employer for this job.</label>
    {error && <p role="alert" className="rounded-2xl bg-[#FFF6F8] px-4 py-3 text-sm font-medium text-[#B0213F]">{error}</p>}
    <div className="flex flex-wrap items-center gap-4"><button disabled={busy} className="primary-action inline-flex min-h-13 flex-1 items-center justify-center rounded-full px-7 text-base font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)] disabled:opacity-50">{busy ? "Sending…" : preview ? "Send application" : "Preview application"}</button>{preview && <button type="button" disabled={busy} onClick={() => setPreview(false)} className="inline-flex min-h-12 items-center rounded-full border-[1.5px] border-[#EFE2DB] bg-white px-5 font-medium">Back</button>}</div>
  </form>;
}
