"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PAY_LABELS, PAY_TYPES } from "@/lib/job-board/display";
import { applicantCountries, type BoardJob } from "@/lib/job-board/model";
import { TAGS, TAG_INFO, parseTags } from "@/lib/job-board/tags";
import { storedPayTerms } from "@/lib/job-board/pay";
import { CompanyLogo } from "./company-logo";
import { parseExampleVideos, platformLabel } from "@/lib/job-board/example-videos-shared";
import { MAX_QUESTIONS, QUESTION_FIELDS } from "@/lib/job-board/clarifications";
import { suggestedCampaignKey } from "@/lib/job-board/live-review";
import { MAX_REJECTION_REASON } from "@/lib/job-board/rejection-email";

export function ReviewForm({ job }: { job: BoardJob }) {
  const tags = parseTags(job.tags);
  // Structured submissions work out the comparable pay themselves; older listings need it set here.
  const structuredPay = Boolean(storedPayTerms(job.submission_terms));
  const [error, setError] = useState(""), [pending, setPending] = useState(false);
  const router = useRouter();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || "").trim();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const countries = value("applicantCountries").toUpperCase().split(/[\s,]+/).filter(Boolean);
    if (countries.some(code => !/^[A-Z]{2}$/.test(code))) { setError("Applicant countries must be two-letter country codes, e.g. US, CA, GB"); return; }
    // "Ask for changes" sends only the questions; the rest of the form is not applied.
    const questions = Array.from({ length: MAX_QUESTIONS }, (_, index) => ({ field: value(`questionField${index}`), message: value(`questionMessage${index}`) })).filter(question => question.message);
    if (action === "clarify" && !questions.length) { setError(`Write 1 to ${MAX_QUESTIONS} questions for the brand`); return; }
    setPending(true); setError("");
    try {
      const response = await fetch("/api/job-board/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        id: job.id, expectedUpdatedAt: job.updated_at, action, company: value("company"), title: value("title"), description: value("description"),
        compensationType: value("compensationType"), compensationText: value("compensationText"), cashAmount: value("cashAmount") ? Number(value("cashAmount")) : null,
        deliverables: value("deliverables"), eligibility: value("eligibility"), usageRights: value("usageRights"), applicationUrl: value("applicationUrl"), applicationEmail: value("applicationEmail"),
        closingAt: value("closingDate") ? `${value("closingDate")}T23:59:59.000Z` : null, applicantCountries: countries, campaignKey: value("campaignKey"), notes: value("notes"), verified: form.get("verified") === "on", rejectionReason: value("rejectionReason"),
        tags: form.getAll("tags").map(String), removeLogo: form.get("removeLogo") === "on", removeExampleVideos: form.get("removeExampleVideos") === "on", ...(action === "clarify" ? { questions } : {}),
        ...(structuredPay ? {} : { payPerVideoUsd: value("payPerVideoUsd") ? Number(value("payPerVideoUsd")) : null }),
      }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Review failed");
      router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Review failed"); }
    finally { setPending(false); }
  }
  const videos = parseExampleVideos(job.example_videos);
  const input = "block w-full mt-1 rounded-xl border border-warm-gray-200 bg-surface px-3 py-2 font-normal";
  return <form onSubmit={save} className="mt-5 grid gap-4 text-sm">
    <div className="grid sm:grid-cols-2 gap-4"><label>Company<input name="company" defaultValue={job.company} maxLength={160} className={input} /></label><label>Title<input name="title" defaultValue={job.title} maxLength={200} className={input} /></label></div>
    {job.company_logo && <div className="flex flex-wrap items-center gap-3"><CompanyLogo company={job.company} file={job.company_logo} size={64} labelled /><span>Logo the brand uploaded. It shows next to the company name on the job page, in the feed and on the company page.</span><label className="inline-flex items-center gap-1.5 font-normal"><input type="checkbox" name="removeLogo" className="accent-rose" />Remove the logo from all of this brand’s listings (wrong brand, offensive or unreadable)</label></div>}
    {videos.length > 0 && <div className="grid gap-1.5"><span>Example videos the brand linked (shown under the brief; check they fit the listing):</span>
      <ul className="list-disc pl-5 font-normal">{videos.map(video => <li key={video.url}><a href={video.url} target="_blank" rel="noopener noreferrer nofollow" className="underline">{platformLabel(video.platform)}: {video.title || video.url}</a>{video.note && <> · “{video.note}”</>}</li>)}</ul>
      <label className="inline-flex items-center gap-1.5 font-normal"><input type="checkbox" name="removeExampleVideos" className="accent-rose" />Remove the example videos from this listing (unrelated, offensive or not the brand’s to share)</label></div>}
    <label>Description<textarea name="description" defaultValue={job.description} maxLength={12000} rows={3} className={input} /></label>
    <div className="grid sm:grid-cols-2 gap-4"><label>Pay type<select name="compensationType" defaultValue={job.compensation_type} className={input}>{PAY_TYPES.map(type => <option key={type} value={type}>{PAY_LABELS[type]}</option>)}</select></label><label>Guaranteed cash amount<input name="cashAmount" type="number" min="0.01" step="0.01" defaultValue={job.cash_amount || ""} className={input} /></label></div>
    {structuredPay
      ? <p className="text-sm text-warm-gray-600">Comparable pay per video: {job.pay_per_video_usd ? `about $${job.pay_per_video_usd} USD` : "none (no guaranteed pay per video)"}. Worked out from the submitted terms; it follows pay corrections here.</p>
      : <label>Comparable guaranteed pay per video (USD)<input name="payPerVideoUsd" type="number" min="0.01" step="0.01" defaultValue={job.pay_per_video_usd ?? ""} className={input} /><span className="text-xs text-warm-gray-600">Older listing without structured terms. Used only for the minimum-pay filter, the “highest pay” sort and alerts, never shown as a price. Leave blank when pay isn’t guaranteed per video.</span></label>}
    <label>Compensation details<textarea name="compensationText" defaultValue={job.compensation_text} maxLength={2000} rows={2} className={input} /></label>
    {[["deliverables", "Deliverables", job.deliverables], ["eligibility", "Eligibility", job.eligibility], ["usageRights", "Usage rights", job.usage_rights]].map(([name, label, value]) => <label key={name}>{label}<textarea name={name} defaultValue={value} maxLength={3000} rows={2} className={input} /></label>)}
    <label>Remote job: countries applicants can be in<input name="applicantCountries" defaultValue={applicantCountries(job.applicant_countries).join(", ")} maxLength={240} placeholder="US, CA, GB" className={input} /><span className="text-xs text-warm-gray-600">Two-letter codes. Only for jobs done 100% remotely. Leave blank when open worldwide: the job page then shows no Google jobs markup.</span></label>
    <fieldset><legend>Tags (platforms, niches, worldwide): they place the listing on its category pages, alerts and feeds</legend>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{TAGS.map(tag => <label key={tag} className="inline-flex items-center gap-1.5 font-normal"><input type="checkbox" name="tags" value={tag} defaultChecked={tags.includes(tag)} className="accent-rose" />{TAG_INFO[tag].label}</label>)}</div></fieldset>
    <label>Application email (only when email applications are explicitly accepted)<input name="applicationEmail" type="email" defaultValue={job.application_email || ""} maxLength={254} className={input} /><span className="text-xs text-warm-gray-600">Leave blank when applications go to the brand’s link.</span></label>
    <label>Application link<input name="applicationUrl" defaultValue={job.application_url} maxLength={2000} className={input} /></label>
    <div className="grid sm:grid-cols-2 gap-4"><label>Closing date (UTC, if stated)<input name="closingDate" type="date" defaultValue={job.closing_at?.slice(0, 10) || ""} className={input} /></label><label>Unique campaign identifier (generated if blank)<input name="campaignKey" defaultValue={job.campaign_key || (job.edit_of ? "unchanged" : suggestedCampaignKey(job))} readOnly={Boolean(job.edit_of)} maxLength={200} placeholder="brand-role-brief-2026-10" className={input} /></label></div>
    <label>Private review notes<textarea name="notes" defaultValue={job.review_notes} maxLength={3000} className={input} /></label>
    <label>Reason for the brand (emailed with a rejection and shown on their dashboard; leave empty for spam or scams to send a generic one)<textarea name="rejectionReason" defaultValue={job.rejection_reason ?? ""} maxLength={MAX_REJECTION_REASON} className={input} /></label>
    <label className="flex items-start gap-2"><input type="checkbox" name="verified" className="mt-1 accent-rose" /><span>I checked the employer, current application availability, pay terms, and destination. I reviewed duplicate campaigns.</span></label>
    {job.status === "pending_review" && <details className="rounded-xl border border-warm-gray-200 p-4"><summary className="cursor-pointer font-medium">Ask for changes: email the brand questions (max {MAX_QUESTIONS}; the notes above are kept)</summary>
      <p className="mt-2 text-xs text-warm-gray-600">The listing leaves the queue as “needs changes” and the brand gets one email. Two rounds at most, 72 hours apart. Not for paid Featured listings.</p>
      {Array.from({ length: MAX_QUESTIONS }, (_, index) => <div key={index} className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr]"><select name={`questionField${index}`} aria-label={`Question ${index + 1} field`} className={input} defaultValue="general">{QUESTION_FIELDS.map(field => <option key={field} value={field}>{field}</option>)}</select><input name={`questionMessage${index}`} aria-label={`Question ${index + 1}`} maxLength={500} placeholder="What should the brand answer or fix?" className={input} /></div>)}
    </details>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex flex-wrap gap-3"><button disabled={pending} name="action" value="publish" className="primary-action text-white rounded-full px-5 py-3 disabled:opacity-50">{job.edit_of ? "Approve changes" : "Approve / renew review"}</button><button disabled={pending} name="action" value="reject" className="border border-warm-gray-200 rounded-full px-5 py-3">{job.edit_of ? "Reject changes" : "Reject / duplicate"}</button><button disabled={pending} name="action" value="close" className="border border-warm-gray-200 rounded-full px-5 py-3">{job.edit_of ? "Drop changes without an email" : "Close listing"}</button>{job.status === "pending_review" && <button disabled={pending} name="action" value="clarify" className="border border-warm-gray-200 rounded-full px-5 py-3">Ask for changes</button>}</div>
  </form>;
}
