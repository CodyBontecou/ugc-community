"use client";
import { useState } from "react";
import type { CreatorCollab } from "@/lib/job-board/collabs";
import { ReportTestimonial } from "./profile-portfolio";

const card = "rounded-[12px] border border-field-line bg-surface";
const shortDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Manage confirmed jobs (design "Manage verified work"): show or hide each, and link one portfolio video to it. */
export function VerifiedWorkManager({ initial, videos }: { initial: CreatorCollab[]; videos: { id: string; title: string }[] }) {
  const [collabs, setCollabs] = useState(initial);
  const [error, setError] = useState("");
  const confirmed = collabs.filter(collab => collab.status === "confirmed");
  const shown = confirmed.filter(collab => !collab.hidden).length;
  const waiting = collabs.filter(collab => collab.status === "requested");
  const revoked = collabs.filter(collab => collab.status === "revoked" && collab.decidedAt);

  async function update(collab: CreatorCollab, change: { shown?: boolean; portfolioItemId?: string | null }) {
    setError("");
    const response = await fetch(`/api/job-board/collabs/${collab.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) { setError(result.error || "Could not save that"); return; }
    setCollabs(current => current.map(existing => existing.id === collab.id ? result.collab : existing));
  }

  return <div className="space-y-5">
    <dl className="grid grid-cols-3 gap-3">{[["On your profile", shown], ["Hidden by you", confirmed.length - shown], ["Waiting for a brand", waiting.length]].map(([label, value]) =>
      <div key={label} className={`${card} p-4`}><dt className="text-[13px] text-warm-gray-600">{label}</dt><dd className="mt-1 font-mono text-2xl text-warm-gray-900">{value}</dd></div>)}</dl>
    {error && <p role="alert" className="text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
    {confirmed.length === 0 && revoked.length === 0
      ? <div className={`${card} p-6 text-sm text-warm-gray-700`}>No verified jobs yet. When a brand hires you through an application you sent here, open <a href="/dashboard#applications" className="font-medium underline underline-offset-4">your applications</a> and choose <strong>Got hired? Ask to confirm</strong>.</div>
      : <ul className="space-y-3">
        {confirmed.map(collab => <li key={collab.id} className={`${card} p-5 [overflow-wrap:anywhere] ${collab.hidden ? "opacity-80" : ""}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-warm-gray-900">{collab.showCompany ? collab.company : "A brand"}</p>
              <p className="text-[13px] text-warm-gray-600">{collab.jobTitle} · confirmed {collab.decidedAt ? shortDate(collab.decidedAt) : ""}{!collab.showCompany ? " · the brand asked to hide its name" : ""}{!collab.testimonial ? " · no testimonial" : ""}{collab.hidden ? " · hidden from your profile" : ""}</p>
            </div>
            <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-warm-gray-900">
              <input type="checkbox" role="switch" checked={!collab.hidden} onChange={event => update(collab, { shown: event.target.checked })} className="size-4 accent-coral-dark" />Show on profile</label>
          </div>
          {collab.testimonial && <figure className="mt-3 rounded-[8px] bg-warm-white p-3.5">
            <blockquote className="text-[15px] text-warm-gray-800">“{collab.testimonial}”</blockquote>
            <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-warm-gray-600">{[collab.testimonialName, collab.testimonialRole].filter(Boolean).join(", ") || "Unsigned"} · written by {collab.company}
              <ReportTestimonial collabId={collab.id} company={collab.company} label="Report a problem with this testimonial" /></figcaption>
          </figure>}
          {!collab.hidden && <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-warm-gray-700">Video from this job
            <select value={collab.portfolioItemId ?? ""} onChange={event => update(collab, { portfolioItemId: event.target.value || null })} className="h-10 max-w-full rounded-[8px] border border-field-line bg-surface px-2.5 text-sm text-warm-gray-900">
              <option value="">None</option>{videos.map(video => <option key={video.id} value={video.id}>{video.title}</option>)}</select></label>}
        </li>)}
        {revoked.map(collab => <li key={collab.id} className={`${card} border-dashed p-5 text-sm text-warm-gray-600`}>
          <p className="font-semibold text-warm-gray-700">{collab.company}</p>
          <p>Removed by ugc.community on {shortDate(collab.decidedAt!)}{collab.revokedNote ? `: ${collab.revokedNote}` : " after a report"}. It no longer counts or shows anywhere. Questions? Reply to the email we sent.</p>
        </li>)}
      </ul>}
    {waiting.length > 0 && <section aria-labelledby="waiting-heading" className={`${card} p-5`}>
      <h2 id="waiting-heading" className="mb-2 text-[15px] font-semibold">Waiting for a brand</h2>
      <ul className="space-y-1.5 text-sm text-warm-gray-700">{waiting.map(collab => <li key={collab.id}>{collab.company} · {collab.jobTitle} · asked {shortDate(collab.createdAt)}, open until {shortDate(collab.expiresAt)}</li>)}</ul>
    </section>}
    <p className="text-xs text-warm-gray-600">Hidden jobs don’t count toward the verified number on your profile or in the directory.</p>
  </div>;
}
