"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SPOTLIGHT_BLURB_MAX } from "@/lib/email-list/spotlight-terms";

type Candidate = { slug: string; name: string; niches: string };
type Saved = { edition: string; blurb: string; consentedAt: string; slug: string | null; name: string; listed: boolean };
const field = "w-full rounded-md border border-warm-gray-300 bg-surface px-3 py-2 text-[15px] text-warm-gray-900 focus:border-warm-gray-900 focus:outline-none";
const monday = (edition: string) => new Date(`${edition}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Admin: choose the creator spotlight for an upcoming Monday jobs email, or remove one. */
export function SpotlightEditor({ mondays, candidates, saved }: { mondays: string[]; candidates: Candidate[]; saved: Saved[] }) {
  const router = useRouter();
  const [edition, setEdition] = useState(mondays.find(day => !saved.some(item => item.edition === day)) ?? mondays[0]);
  const [slug, setSlug] = useState(""), [blurb, setBlurb] = useState(""), [consented, setConsented] = useState(false);
  const [state, setState] = useState<"idle" | "saving">("idle"), [message, setMessage] = useState("");
  const taken = saved.find(item => item.edition === edition);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setState("saving"); setMessage("");
    const response = await fetch("/api/admin/email/spotlight", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ edition, slug, blurb, consented }) }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setState("idle");
    if (!response?.ok) { setMessage(body?.error || "Could not save the spotlight"); return; }
    setMessage(`Saved for ${monday(edition)}.`); setSlug(""); setBlurb(""); setConsented(false);
    // Move on to the next Monday without one, so the next save doesn't replace this one by accident.
    const free = mondays.find(day => day !== edition && !saved.some(item => item.edition === day));
    if (free) setEdition(free);
    router.refresh();
  }
  async function remove(day: string) {
    const response = await fetch(`/api/admin/email/spotlight?edition=${encodeURIComponent(day)}`, { method: "DELETE" }).catch(() => null);
    setMessage(response?.ok ? `Removed the spotlight for ${monday(day)}.` : "Could not remove it");
    router.refresh();
  }

  return <div className="space-y-5">
    {saved.length > 0 && <ul className="divide-y divide-warm-gray-200 rounded-[12px] border border-warm-gray-200">
      {saved.map(item => <li key={item.edition} className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-warm-gray-600">{monday(item.edition)}</p>
          <p className="font-medium">{item.slug ? <a href={`/ugc-creators/${item.slug}`} target="_blank" rel="noopener" className="underline underline-offset-4">{item.name}</a> : item.name}</p>
          <p className="mt-1 text-sm text-warm-gray-700">{item.blurb}</p>
          {!item.listed && <p className="mt-1 text-sm font-medium text-[#B0213F] dark:text-[#FF9DB0]">No longer listed in the directory, so the email will go out without a spotlight.</p>}
        </div>
        <button type="button" onClick={() => remove(item.edition)} className="rounded-md border border-warm-gray-300 bg-surface px-3 py-1.5 text-sm">Remove</button>
      </li>)}
    </ul>}

    <form onSubmit={save} className="space-y-4 rounded-[12px] border border-warm-gray-200 bg-surface p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Monday
          <select value={edition} onChange={event => setEdition(event.target.value)} className={`${field} mt-1.5`}>
            {mondays.map(day => <option key={day} value={day}>{monday(day)}{saved.some(item => item.edition === day) ? " (has one)" : ""}</option>)}
          </select>
        </label>
        <label className="block text-sm font-medium">Creator
          <select value={slug} onChange={event => setSlug(event.target.value)} required className={`${field} mt-1.5`}>
            <option value="">Choose from the directory</option>
            {candidates.map(creator => <option key={creator.slug} value={creator.slug}>{creator.name}{creator.niches ? ` · ${creator.niches.slice(0, 40)}` : ""}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">Why we’re featuring them
        <textarea value={blurb} onChange={event => setBlurb(event.target.value)} rows={3} maxLength={SPOTLIGHT_BLURB_MAX} required className={`${field} mt-1.5`} placeholder="Two sentences about their work, in plain words." />
        <span className="mt-1 block text-xs font-normal text-warm-gray-600">{blurb.trim().length}/{SPOTLIGHT_BLURB_MAX}. Shown under their name, photo and niches, with a link to their profile.</span>
      </label>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={consented} onChange={event => setConsented(event.target.checked)} className="mt-0.5 size-4" />
        <span>The creator agreed to be featured in the Monday email. <span className="text-warm-gray-600">Being in the directory isn’t enough: ask them first.</span></span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "saving" || !consented} className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-on-ink disabled:opacity-50">{state === "saving" ? "Saving…" : taken ? "Replace Spotlight" : "Save Spotlight"}</button>
        <p role="status" className="text-sm text-warm-gray-700">{message}</p>
      </div>
    </form>
  </div>;
}
