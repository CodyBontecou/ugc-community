"use client";
import { track } from "@/lib/analytics/client";
import { useState, type FormEvent } from "react";
import { creatorProfileSchema, generateProfile, type CreatorProfile } from "@/lib/job-board/profiles";
import { CreatorProfileView } from "./creator-profile-view";
import { ProfileAccountHeader } from "./profile-account-header";
export function ProfileEditor({ initial, initialShareId, initialSearchable = false, initialPublicSlug, accountEmail, accountName }: { initial: CreatorProfile; initialShareId?: string; initialSearchable?: boolean; initialPublicSlug?: string | null; accountEmail: string; accountName?: string }) {
  const [profile, setProfile] = useState(initial);
  const [brief, setBrief] = useState(initial.bio);
  const [shareId, setShareId] = useState(initialShareId);
  const [searchable, setSearchable] = useState(initialSearchable);
  const [publicSlug, setPublicSlug] = useState(initialPublicSlug);
  const [savedSearchable, setSavedSearchable] = useState(initialSearchable);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const [generated, setGenerated] = useState(Boolean(initialShareId));
  const input = "block min-w-0 w-full mt-2 rounded-2xl border-[1.5px] border-field-line bg-field px-4 py-3.5 text-base font-normal text-warm-gray-900 placeholder:text-warm-gray-400 hover:border-field-line-strong focus:border-coral-dark focus:bg-surface focus:outline-none focus:ring-4 focus:ring-coral/25";
  function update(key: keyof CreatorProfile, value: string) { setProfile(current => ({ ...current, [key]: value })); setSaved(false); }
  function generate() {
    if (brief.trim().length < 20) { setError("Add a short brief about the content you make (at least 20 characters)."); return; }
    setProfile(current => ({ ...current, ...generateProfile({ ...current, brief }) }));
    track("profile_draft", { form: "profile" });
    setGenerated(true); setSaved(false); setError("");
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSaved(false);
    const parsed = creatorProfileSchema.safeParse(profile);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message || "Complete your profile"); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/job-board/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...parsed.data, searchable }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save profile");
      setShareId(result.shareId); setPublicSlug(result.publicSlug); setSavedSearchable(Boolean(result.searchable)); setSaved(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save profile"); }
    finally { setBusy(false); }
  }
  return <div className="space-y-8"><ProfileAccountHeader email={accountEmail} name={accountName} hasProfile={Boolean(shareId)} /><div className="grid lg:grid-cols-2 gap-8 items-start"><form onSubmit={save} className="min-w-0 space-y-5 rounded-[28px] border border-peach-200 bg-surface p-5 shadow-warm sm:p-8">
    <h2 className="text-2xl">{shareId ? "Edit your creator details" : "Your creator details"}</h2>
    <p className="text-sm text-warm-gray-600">Add your details, generate a draft, and edit it before saving. We only use the facts you provide.</p>
    {([["name", "Name", 100], ["location", "Location (optional)", 160], ["niches", "Content niches (optional)", 300]] as const).map(([key, label, max]) => <label key={key} className="block text-sm font-semibold text-warm-gray-800">{label}<input value={profile[key]} onChange={e => update(key, e.target.value)} required={key === "name"} maxLength={max} className={input} /></label>)}
    <label className="block text-sm font-semibold text-warm-gray-800">Tell us about your work<textarea value={brief} onChange={e => setBrief(e.target.value)} maxLength={1600} rows={4} placeholder="What do you create? Which products or styles do you work with? Add relevant experience in your own words." className={input} /></label>
    <button type="button" onClick={generate} className="inline-flex min-h-12 w-full items-center justify-center rounded-full border-[1.5px] border-dashed border-peach-line bg-tint px-5 font-semibold text-clay hover:border-solid hover:bg-peach-100 sm:w-auto">{generated ? "Regenerate profile draft" : "Generate my profile"}</button>
    <label className="block text-sm font-semibold text-warm-gray-800">Headline<input value={profile.headline} onChange={e => update("headline", e.target.value)} required maxLength={160} className={input} /></label>
    <label className="block text-sm font-semibold text-warm-gray-800">About you<textarea value={profile.bio} onChange={e => update("bio", e.target.value)} required minLength={20} maxLength={2000} rows={5} className={input} /></label>
    {([["instagram", "Instagram URL"], ["tiktok", "TikTok URL"], ["youtube", "YouTube URL"], ["portfolio", "Portfolio or work samples URL"]] as const).map(([key, label]) => <label key={key} className="block text-sm font-semibold text-warm-gray-800">{label}<input type="url" value={profile[key]} onChange={e => update(key, e.target.value)} maxLength={2000} placeholder="https://" className={input} /></label>)}
    <p className="text-sm text-warm-gray-600">Add at least one social or portfolio link.</p>
    <label className="block text-sm font-semibold text-warm-gray-800">Availability (optional)<input value={profile.availability} onChange={e => update("availability", e.target.value)} maxLength={300} placeholder="For example: available for two projects in November" className={input} /></label>
    <label className="flex items-start gap-3 rounded-2xl bg-tint p-4 text-sm text-warm-gray-700"><input type="checkbox" required className="mt-0.5 size-5 shrink-0 accent-coral-dark" />I agree to create a profile accessible to anyone with its link and share it with employers when I apply. My email stays off the profile page.</label>
    <label className="flex items-start gap-3 rounded-2xl border-[1.5px] border-field-line p-4 text-sm text-warm-gray-700"><input type="checkbox" checked={searchable} onChange={e => { setSearchable(e.target.checked); setSaved(false); }} className="mt-0.5 size-5 shrink-0 accent-coral-dark" /><span><span className="block font-semibold text-warm-gray-900">List me in the UGC creator directory (optional)</span>Brands can find your profile on ugc.community/ugc-creators, and search engines like Google can show it in results. Your email stays private. You can turn this off at any time; search engines may take a few weeks to drop the page.</span></label>
    {error && <p role="alert" className="rounded-2xl bg-error-soft px-4 py-3 text-sm font-medium text-error">{error}</p>}
    {saved && <p role="status" className="rounded-2xl bg-success-soft px-4 py-3 text-sm font-medium text-success">Profile saved. You can now quick apply to email-enabled jobs.</p>}
    <button disabled={busy} className="primary-action inline-flex min-h-13 w-full items-center justify-center rounded-full px-7 text-base font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)] disabled:opacity-50 sm:w-auto">{busy ? "Saving…" : shareId ? "Save profile changes" : "Create my quick-apply profile"}</button>
  </form><div className="min-w-0 space-y-4"><p className="flex items-center gap-2 text-[13px] font-semibold text-warm-gray-600"><span aria-hidden="true" className="size-2 rounded-full bg-sun" />Live preview · what brands see</p><CreatorProfileView profile={profile} />{savedSearchable && publicSlug && <a href={`/ugc-creators/${publicSlug}`} className="inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">View your public directory page</a>}{shareId && <a href={`/creator-profile/${shareId}`} className="inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">View saved profile</a>}<p className="text-sm text-warm-gray-600">Future applications use your latest saved profile. Applications already submitted keep their original details.</p><a href="/jobs" className="inline-block underline">Browse jobs</a></div></div></div>;
}
