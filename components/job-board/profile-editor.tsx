"use client";
import { listProfile } from "@/components/community/list-me-prompt";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Check, Copy, LoaderCircle, Sparkles } from "lucide-react";
import { track } from "@/lib/analytics/client";
import { creatorProfileSchema, generateProfile, type CreatorProfile } from "@/lib/job-board/profiles";
import { BRAND_KIT_EVENT, accentVars, type PublicBrand } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar, CreatorCover } from "./creator-identity";
import { ShowcaseSteps } from "./showcase-steps";
import { pickSuggestions, type SuggestedJob } from "@/lib/job-board/profile-suggestions";
import { payFigure } from "@/lib/job-board/showcase-display";

type Key = keyof CreatorProfile | "links" | "consent";
const LABEL: Partial<Record<Key, string>> = { name: "Name", headline: "Headline", bio: "About you", links: "work links", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", portfolio: "Portfolio", consent: "sharing consent" };
const LINKS = [["instagram", "Instagram", "https://instagram.com/…"], ["tiktok", "TikTok", "https://tiktok.com/@…"], ["youtube", "YouTube", "https://youtube.com/@…"], ["portfolio", "Portfolio", "https://…"]] as const;

const card = "rounded-[12px] border border-field-line bg-surface";
const field = "mt-1.5 block w-full min-w-0 rounded-[6px] border border-field-line bg-surface px-3 py-2.5 text-[15px] text-warm-gray-900 placeholder:text-warm-gray-500 hover:border-field-line-strong focus:border-ink focus:outline-none focus:ring-4 focus:ring-ink/10 aria-[invalid=true]:border-[#E5484D] aria-[invalid=true]:bg-[#FFF5F5] dark:aria-[invalid=true]:bg-[#2A1517]";
const label = "block text-sm font-medium text-warm-gray-900";
const optional = "font-normal text-warm-gray-500";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-60";
const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";

/** Field errors from the profile rules, keyed by field; the "at least one link" rule belongs to the links group. */
function problemsOf(profile: CreatorProfile, needsConsent: boolean, consent: boolean) {
  const out = new Map<Key, string>();
  const parsed = creatorProfileSchema.safeParse(profile);
  if (!parsed.success) for (const issue of parsed.error.issues) {
    const key = (issue.path[0] as Key | undefined) || "links";
    if (!out.has(key)) out.set(key, issue.message);
  }
  if (needsConsent && !consent) out.set("consent", "Agree to share your profile with the brands you apply to");
  return out;
}

function Err({ id, children }: { id: string; children: string }) {
  return <p id={id} className="mt-1.5 flex items-center gap-1.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="shrink-0" />{children}</p>;
}

/** The card brands see, kept in step with the form. */
function PreviewCard({ profile, brand, shadow = false }: { profile: CreatorProfile; brand?: PublicBrand | null; shadow?: boolean }) {
  const niches = profile.niches.split(",").map(niche => niche.trim()).filter(Boolean).slice(0, 4);
  const links = LINKS.filter(([key]) => profile[key].trim()).map(([, name]) => name);
  // Their brand kit, else the creator's colour (as on the directory and their public page) once they type a name.
  const seed = profile.name.trim() || undefined;
  return <div style={accentVars(brand?.accent ?? null)} className={`${card} overflow-hidden ${shadow ? "shadow-[0_16px_40px_-22px_rgba(0,0,0,0.25)] dark:shadow-none" : ""}`}>
    <CreatorCover brand={brand} seed={seed} className="h-16" />
    <div className="px-5 pb-5 [overflow-wrap:anywhere]">
      <CreatorAvatar name={profile.name.trim() || "?"} brand={brand} seed={seed} className="relative -mt-[26px] size-[52px] border-[3px] border-surface text-[19px]" />
      <p className="mb-0.5 mt-2.5 text-lg font-semibold">{profile.name.trim() || <span className="font-normal italic text-warm-gray-500">Your name</span>}</p>
      <p className="mb-3 text-sm text-warm-gray-600">{profile.headline.trim() || <span className="italic text-warm-gray-500">Your headline</span>}</p>
      {profile.availability.trim() && <span className="mb-3 inline-flex min-h-[26px] items-center gap-1.5 rounded-full bg-warm-gray-100 px-2.5 text-xs font-medium"><span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-ink" />{profile.availability.trim()}</span>}
      <p className={`mb-3.5 whitespace-pre-line text-sm leading-[1.55] ${profile.bio.trim() ? "" : "italic text-warm-gray-500"}`}>{profile.bio.trim() || "About you will show here."}</p>
      {niches.length > 0 && <div className="mb-3.5 flex flex-wrap gap-1.5">{niches.map(niche => <span key={niche} className="inline-flex h-[26px] items-center rounded-full bg-peach-100 px-2.5 text-xs capitalize">{niche}</span>)}</div>}
      {links.length > 0 && <p className="text-[13px] text-warm-gray-600">{links.join(" · ")}</p>}
    </div>
  </div>;
}

/** Up to three open jobs that fit the saved niches, so a new profile has a next step. Clicks count as brief opens on
 *  /apply-profile, with the card's position. */
function JobSuggestions({ jobs }: { jobs: SuggestedJob[] }) {
  if (!jobs.length) return null;
  return <section aria-labelledby="suggested-heading" className="mb-6">
    <h3 id="suggested-heading" className="mb-2.5 text-[15px] font-semibold">Jobs you can apply to now</h3>
    <ul className="flex flex-col gap-2">
      {jobs.map((job, index) => {
        const pay = payFigure(job);
        return <li key={job.id}>
          <a href={`/jobs/${job.id}`} onClick={() => track("job_brief_open", { jobId: job.id, position: index + 1, featured: job.featured })}
            className="flex min-h-[60px] items-center justify-between gap-3 rounded-[10px] border border-field-line px-3.5 py-2.5 hover:border-field-line-strong hover:bg-peach-100">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{job.title}</span>
              <span className="block truncate text-[13px] text-warm-gray-600">{job.company}{job.quick ? " · Quick apply" : ""}</span>
            </span>
            <span className="shrink-0 text-right text-sm font-semibold">{pay.value}{pay.unit && <span className="block text-[11px] font-normal text-warm-gray-600">{pay.unit}</span>}</span>
          </a>
        </li>;
      })}
    </ul>
  </section>;
}

/** The calendar card's data: two weeks of painted days from this Monday, the next opening and a summary. */
export type CalendarCard = { strip: ("open" | "limited" | "booked" | "away" | "past" | null)[]; next: string | null; summary: string } | null;
const STRIP: Record<string, string> = { open: "bg-warm-gray-500", limited: "bg-[#FFE1B0]", booked: "bg-[#3A302B] dark:bg-[#E5E5E5]", away: "bg-[#EAE1DB] dark:bg-[#333333]", past: "bg-transparent", none: "bg-warm-gray-100 dark:bg-[#262626]" };

export function ProfileEditor({ initial, initialShareId, initialSearchable = false, initialInvitesOff = false, initialPublicSlug, returnTo, calendar, suggestions = [], initialBrand = null, videos = 0 }: {
  initial: CreatorProfile; initialShareId?: string; initialSearchable?: boolean; initialInvitesOff?: boolean; initialPublicSlug?: string | null;
  /** The application to go back to after saving, when the creator came here from one. */
  returnTo?: string;
  /** Open jobs to suggest after saving when there's no application to return to (ranked by the saved niches). */
  suggestions?: SuggestedJob[];
  /** undefined: no saved profile yet, so no calendar; null: none set up. */
  calendar?: CalendarCard;
  /** Their saved brand kit; the kit editor below the form updates it live (BRAND_KIT_EVENT). */
  initialBrand?: PublicBrand | null;
  /** How many portfolio videos they have (brands see them on the profile); drives the "Get picked by brands" steps. */
  videos?: number;
}) {
  const [profile, setProfile] = useState(initial);
  const [brand, setBrand] = useState(initialBrand);
  useEffect(() => {
    const follow = (event: Event) => setBrand((event as CustomEvent<PublicBrand>).detail);
    window.addEventListener(BRAND_KIT_EVENT, follow);
    return () => window.removeEventListener(BRAND_KIT_EVENT, follow);
  }, []);
  const [brief, setBrief] = useState(initial.bio);
  const [shareId, setShareId] = useState(initialShareId);
  const [searchable, setSearchable] = useState(initialSearchable);
  const [invitesOff, setInvitesOff] = useState(initialInvitesOff);
  const [publicSlug, setPublicSlug] = useState(initialPublicSlug);
  const [savedSearchable, setSavedSearchable] = useState(initialSearchable);
  const [listing, setListing] = useState<"idle" | "saving" | "failed">("idle");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"editing" | "saving" | "failed" | "saved">("editing");
  const [attempted, setAttempted] = useState(false), [failure, setFailure] = useState("");
  const [draftNote, setDraftNote] = useState(""), [copied, setCopied] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const needsConsent = !shareId;
  const problems = attempted ? problemsOf(profile, needsConsent, consent) : new Map<Key, string>();
  const err = (key: Key) => problems.get(key);
  const aria = (key: Key) => ({ "aria-invalid": err(key) ? true : undefined, "aria-describedby": err(key) ? `${key}-err` : undefined });

  function update(key: keyof CreatorProfile, value: string) { setProfile(current => ({ ...current, [key]: value })); if (state === "failed") setState("editing"); }
  function generate() {
    if (brief.trim().length < 20) { setDraftNote("Write at least 20 characters about what you make first."); return; }
    setProfile(current => ({ ...current, ...generateProfile({ ...current, brief }) }));
    track("profile_draft", { form: "profile" });
    setDraftNote("Draft added to Headline and About you. Edit it, then save.");
  }
  function focus(key: Key) {
    const target = key === "links" ? "instagram" : key;
    formRef.current?.querySelector<HTMLElement>(`[name="${target}"]`)?.focus();
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setAttempted(true); setFailure("");
    const found = problemsOf(profile, needsConsent, consent);
    if (found.size) { requestAnimationFrame(() => document.getElementById("profile-problems")?.focus()); return; }
    setState("saving");
    try {
      const response = await fetch("/api/job-board/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...creatorProfileSchema.parse(profile), searchable, invitesOff }) });
      const result = await response.json().catch(() => ({})) as { error?: string; shareId?: string; publicSlug?: string | null; searchable?: boolean };
      if (!response.ok) { setFailure(result.error || ""); setState("failed"); return; }
      setShareId(result.shareId); setPublicSlug(result.publicSlug); setSavedSearchable(Boolean(result.searchable));
      setState("saved"); setAttempted(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      // A network failure: the browser's own wording isn't meant for people, so use ours.
      setFailure(""); setState("failed");
    }
  }

  if (state === "saved" && shareId) {
    const shareUrl = `${typeof window === "undefined" ? "" : window.location.origin}/creator-profile/${shareId}`;
    return <section aria-labelledby="saved-heading" className={`${card} grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] overflow-hidden`}>
      <div className="p-6 sm:p-9">
        <p role="status" className="mb-6 flex items-center gap-3 rounded-[10px] bg-[#E9F8EE] px-4 py-3 text-sm text-[#0F5C2E] dark:bg-[#12291D] dark:text-[#8FE0B5]"><Check size={18} aria-hidden="true" className="shrink-0" />Profile saved. You can now quick apply to email-enabled jobs.</p>
        <h2 id="saved-heading" className="mb-2 text-[26px] tracking-[-0.03em]">You’re ready to apply</h2>
        <p className="mb-5 text-[15px] text-warm-gray-600">Future applications use your latest saved profile. Applications already submitted keep their original details.</p>
        <div className="mb-6 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3 rounded-[10px] border border-field-line px-3.5 py-3">
            <span className="min-w-0"><span className="block text-sm font-medium">Shareable link</span><a href={`/creator-profile/${shareId}`} className="block truncate font-mono text-[13px] text-warm-gray-600 hover:underline">{shareUrl.replace(/^https?:\/\//, "")}</a></span>
            <button type="button" className={`${secondary} h-9 shrink-0`} onClick={() => navigator.clipboard?.writeText(shareUrl).then(() => setCopied(true), () => {})}>{copied ? <><Check size={14} aria-hidden="true" />Copied</> : <><Copy size={14} aria-hidden="true" />Copy</>}</button>
          </div>
          <div className={`flex items-center justify-between gap-3 rounded-[10px] border px-3.5 py-3 ${savedSearchable ? "border-[#FFC2D2] bg-[#FFF7F4] dark:border-[#5A2A3A] dark:bg-[#2A1C18]" : "border-field-line"}`}>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{savedSearchable ? "Listed in the creator directory" : "Not listed in the creator directory"}</span>
              {savedSearchable && publicSlug ? <a href={`/ugc-creators/${publicSlug}`} className="block truncate font-mono text-[13px] text-warm-gray-900 underline underline-offset-[3px]">ugc.community/ugc-creators/{publicSlug}</a>
                : <span className="block text-[13px] text-warm-gray-600">{listing === "failed" ? "We couldn’t list it. Please try again." : "Only brands you apply to see it. List it so brands can find you and invite you to their jobs; your email stays private."}</span>}
            </span>
            {savedSearchable ? <span aria-hidden="true" className="relative h-5 w-9 shrink-0 rounded-full bg-[#E0457B]"><span className="absolute right-0.5 top-0.5 size-4 rounded-full bg-white" /></span>
              : <button type="button" disabled={listing === "saving"} className={`${secondary} h-9 shrink-0`} onClick={async () => {
                setListing("saving");
                try { setPublicSlug(await listProfile("profile")); setSavedSearchable(true); setListing("idle"); } catch { setListing("failed"); }
              }}>{listing === "saving" ? "Listing…" : "List me"}</button>}
          </div>
        </div>
        <div className="mb-6"><ShowcaseSteps hasPhoto={Boolean(brand?.photo)} videos={videos} /></div>
        {!returnTo && <JobSuggestions jobs={pickSuggestions(suggestions, profile.niches)} />}
        <div className="flex flex-wrap gap-2">
          {returnTo ? <a href={returnTo} className={primary}>Back to your application</a> : <Link href="/jobs" className={primary}>Browse all jobs</Link>}
          <button type="button" className={secondary} onClick={() => setState("editing")}>Keep editing</button>
        </div>
      </div>
      <div className="flex items-center justify-center border-field-line bg-warm-gray-100 p-6 sm:p-9 dark:bg-none dark:bg-warm-white min-[920px]:border-l">
        <div className="w-full max-w-[360px]"><PreviewCard profile={profile} brand={brand} shadow /></div>
      </div>
    </section>;
  }

  const listed = [...problems.keys()];
  return <div className="flex flex-wrap items-start gap-7">
    <form ref={formRef} onSubmit={save} noValidate className="flex min-w-0 flex-[999_1_600px] flex-col gap-4">
      {listed.length > 0 && <section id="profile-problems" tabIndex={-1} role="alert" className="flex items-start gap-2.5 rounded-[12px] border border-[#F5C2C4] bg-[#FFF5F5] px-[18px] py-3.5 text-sm text-[#A51D26] dark:border-[#5A2A2D] dark:bg-[#2A1517] dark:text-[#FF8A8F]">
        <AlertCircle size={18} aria-hidden="true" className="mt-px shrink-0" />
        <span>{listed.length === 1 ? "1 thing" : `${listed.length} things`} to fix: {listed.map((key, index) => <span key={key}>{index ? index === listed.length - 1 ? " and " : ", " : ""}<button type="button" onClick={() => focus(key)} className="underline underline-offset-[3px]">{LABEL[key] || key}</button></span>)}.</span>
      </section>}

      <section aria-labelledby="about-work" className={`${card} px-6 py-[22px]`}>
        <h2 id="about-work" className="mb-3.5 text-lg">Tell us about your work</h2>
        <div className="mb-3.5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3.5">
          <label className={label}>Name<input name="name" value={profile.name} onChange={e => update("name", e.target.value)} maxLength={100} autoComplete="name" className={field} {...aria("name")} />{err("name") && <Err id="name-err">{err("name")!}</Err>}</label>
          <label className={label}>Location <span className={optional}>(optional)</span><input name="location" value={profile.location} onChange={e => update("location", e.target.value)} maxLength={160} placeholder="Austin, TX" className={field} /></label>
          <label className={label}>Niches <span className={optional}>(optional)</span><input name="niches" value={profile.niches} onChange={e => update("niches", e.target.value)} maxLength={300} placeholder="Skincare, lifestyle" className={field} /></label>
        </div>
        <label className={label}>A few lines about what you make<textarea name="brief" value={brief} onChange={e => setBrief(e.target.value)} maxLength={1600} rows={3} placeholder="What you film, your style, how fast you deliver. Only facts you’re happy for brands to read." className={field} /></label>
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={generate} className={secondary}><Sparkles size={15} aria-hidden="true" />{profile.headline || profile.bio ? "Regenerate the draft" : "Generate a draft"}</button>
          <span role="status" className="text-[13px] text-warm-gray-600">{draftNote || "Fills the headline and About you. Nothing is saved until you save."}</span>
        </div>
      </section>

      <section aria-label="Your profile" className={`${card} flex flex-col gap-4 px-6 py-[22px]`}>
        <div>
          <label className={label}>Headline<input name="headline" value={profile.headline} onChange={e => update("headline", e.target.value)} maxLength={160} className={field} {...aria("headline")} /></label>
          {err("headline") ? <Err id="headline-err">{err("headline")!}</Err> : <p className="mt-1 text-right font-mono text-xs text-warm-gray-500">{profile.headline.length} / 160</p>}
        </div>
        <div>
          <label className={label}>About you<textarea name="bio" value={profile.bio} onChange={e => update("bio", e.target.value)} maxLength={2000} rows={5} className={field} {...aria("bio")} /></label>
          {err("bio") ? <Err id="bio-err">{err("bio")!}</Err> : <p className="mt-1 text-right font-mono text-xs text-warm-gray-500">{profile.bio.length} / 2,000</p>}
        </div>
        <div>
          <span className={label}>Availability calendar <span className={optional}>(optional)</span></span>
          {calendar === undefined ? <p className="mt-1.5 rounded-[10px] border border-dashed border-field-line px-4 py-3 text-[13px] text-warm-gray-600">Save your profile first, then paint the days you can take work.</p>
            : <Link href="/apply-profile/availability" className="mt-1.5 flex flex-wrap items-center gap-3.5 rounded-[10px] border border-field-line bg-surface px-4 py-3.5 hover:border-field-line-strong">
              <span aria-hidden="true" className="grid grid-cols-[repeat(7,14px)] gap-[3px]">{(calendar?.strip || Array(14).fill(null)).map((kind, index) => <span key={index} className={`h-3.5 rounded-[3px] ${STRIP[kind || "none"]}`} />)}</span>
              <span className="min-w-0 flex-[1_1_200px]"><span className="block text-[15px] font-semibold">{calendar?.next ? `Next opening ${calendar.next}` : calendar ? "No open days yet" : "Set up your calendar"}</span><span className="block text-[13px] text-warm-gray-600">{calendar?.summary || "Show brands when you can take work, in their time zone."}</span></span>
              <span className={`${secondary} h-9`}>{calendar ? "Edit calendar" : "Set up"}</span>
            </Link>}
        </div>
        <label className={label}>Availability note <span className={optional}>(optional)</span><input name="availability" value={profile.availability} onChange={e => update("availability", e.target.value)} maxLength={300} placeholder="For example: open for two projects in January" className={field} /></label>
        <fieldset aria-describedby={err("links") ? "links-err" : undefined}>
          <legend className={`${label} mb-1.5`}>Work links</legend>
          {err("links") ? <Err id="links-err">{err("links")!}</Err> : <p className="text-[13px] text-warm-gray-600">At least one social or portfolio link.</p>}
          <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">
            {LINKS.map(([key, name, placeholder]) => <div key={key}>
              <label className="block text-[13px] text-warm-gray-900">{name}<input name={key} type="url" inputMode="url" value={profile[key]} onChange={e => update(key, e.target.value)} maxLength={2000} placeholder={placeholder} className={field} {...aria(err(key) ? key : err("links") ? "links" : key)} /></label>
              {err(key) && <Err id={`${key}-err`}>{err(key)!}</Err>}
            </div>)}
          </div>
        </fieldset>
        {needsConsent && <div>
          <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-field-line bg-warm-white p-3.5 text-sm">
            <input name="consent" type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-px size-[18px] shrink-0 accent-[#E0457B]" {...aria("consent")} />
            <span>I agree to create a profile anyone with its link can open, and to share it with the brands I apply to. My email stays off the profile page.</span>
          </label>
          {err("consent") && <Err id="consent-err">{err("consent")!}</Err>}
        </div>}
        <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-field-line bg-warm-white p-3.5">
          <input type="checkbox" checked={searchable} onChange={e => setSearchable(e.target.checked)} className="mt-px size-[18px] shrink-0 accent-[#E0457B]" />
          <span><span className="block text-sm font-medium">List me in the UGC creator directory <span className={optional}>(optional)</span></span>
            <span className="block text-[13px] text-warm-gray-600">Brands can find your profile and invite you to apply to their jobs, and search engines like Google can show it. Your email stays private. Turning it off later can take search engines a few weeks to catch up.</span></span>
        </label>
        {searchable && <label className="ml-[30px] flex cursor-pointer items-start gap-3 rounded-[10px] border border-field-line bg-warm-white p-3.5">
          <input type="checkbox" checked={!invitesOff} onChange={e => setInvitesOff(!e.target.checked)} className="mt-px size-[18px] shrink-0 accent-[#E0457B]" />
          <span><span className="block text-sm font-medium">Brands can invite me to apply to their jobs</span>
            <span className="block text-[13px] text-warm-gray-600">A brand with a live listing can send you one email about it, through us. They never see your email address. At most 3 a week.</span></span>
        </label>}
      </section>

      <div className={`${card} overflow-hidden`}>
        {state === "failed" && <p role="alert" className="border-b border-[#F5C2C4] bg-[#FFF5F5] px-[18px] py-3 text-sm text-[#A51D26] dark:border-[#5A2A2D] dark:bg-[#2A1517] dark:text-[#FF8A8F]">{failure || "We couldn’t save your profile. Your edits are still here. Please try again."}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3.5">
          <span role="status" className="text-[13px] text-warm-gray-600">{state === "saving" ? "Saving…" : state === "failed" ? "Not saved" : "Future applications use your latest saved profile."}</span>
          <button type="submit" disabled={state === "saving"} className={`${primary} ${state === "saving" ? "cursor-progress opacity-85" : ""}`}>
            {state === "saving" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Saving…</> : state === "failed" ? "Try again" : shareId ? "Save profile" : "Create my profile"}
          </button>
        </div>
      </div>
    </form>

    <aside aria-label="Live preview" className="w-full min-w-0 flex-[1_1_320px] md:max-w-[380px] lg:sticky lg:top-24">
      {/* Above the preview: the aside is sticky and can be taller than the window, so anything below it may be out of reach. */}
      {shareId && <div className="mb-4"><ShowcaseSteps hasPhoto={Boolean(brand?.photo)} videos={videos} compact /></div>}
      <p className="mb-2.5 font-mono text-xs text-warm-gray-600">Live preview · what brands see</p>
      <PreviewCard profile={profile} brand={brand} />
      {shareId && <p className="mt-3 text-[13px]"><a href={`/creator-profile/${shareId}`} className="text-warm-gray-700 underline underline-offset-4">Open your saved profile</a>{savedSearchable && publicSlug && <> · <a href={`/ugc-creators/${publicSlug}`} className="text-warm-gray-700 underline underline-offset-4">directory page</a></>}</p>}
    </aside>
  </div>;
}
