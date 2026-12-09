"use client";
import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { LISTING_PROMPTS } from "@/lib/analytics/browser";

type Prompt = typeof LISTING_PROMPTS[number];
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:border-field-line-strong hover:bg-tint disabled:opacity-50";

/** Lists the signed-in creator's saved profile. Returns the public page slug, or throws. */
export async function listProfile(prompt: Prompt) {
  const response = await fetch("/api/job-board/profile/listing", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listed: true, prompt }) });
  const result = await response.json().catch(() => ({})) as { listed?: boolean; publicSlug?: string | null };
  if (!response.ok || !result.listed) throw new Error("Could not list the profile");
  return result.publicSlug ?? null;
}

/**
 * Asks a creator whose profile is unlisted to list it in the directory, at a moment they just did something for it:
 * added a portfolio video or sent an application (the saved-profile screen has its own "List me" row). One click
 * lists it. "Not now" hides this prompt in this browser; each moment is asked once.
 */
export function ListMePrompt({ prompt, className = "" }: { prompt: Prompt; className?: string }) {
  const key = `ugc-list-prompt-${prompt}`;
  const [state, setState] = useState<"hidden" | "ask" | "saving" | "listed" | "failed">("hidden");
  const [slug, setSlug] = useState<string | null>(null);
  useEffect(() => { if (localStorage.getItem(key) !== "dismissed") setState("ask"); }, [key]);
  if (state === "hidden") return null;

  async function list() {
    setState("saving");
    try { setSlug(await listProfile(prompt)); setState("listed"); localStorage.setItem(key, "dismissed"); } catch { setState("failed"); }
  }
  function dismiss() { localStorage.setItem(key, "dismissed"); setState("hidden"); }

  return <section aria-labelledby={`list-me-${prompt}`} className={`relative rounded-[12px] border border-field-line bg-warm-white p-5 text-left ${className}`}>
    {state === "listed" ? <div role="status">
      <h2 id={`list-me-${prompt}`} className="flex items-center gap-2 text-[16px] font-semibold tracking-[-0.01em]"><Check size={16} aria-hidden="true" className="text-[#0F6B33] dark:text-[#8FE0B5]" />You’re listed in the creator directory</h2>
      <p className="mt-1 text-sm text-warm-gray-600">Brands can find you now and invite you to their jobs, at most 3 invites a week. You can turn either off any time on your profile.</p>
      {slug && <a href={`/ugc-creators/${slug}`} className={`${button} mt-3`}>View your public page</a>}
    </div> : <>
      <button type="button" onClick={dismiss} className="absolute right-2.5 top-2.5 inline-flex size-9 items-center justify-center rounded-full text-warm-gray-500 hover:bg-peach-100" aria-label="Not now"><X size={16} /></button>
      <h2 id={`list-me-${prompt}`} className="pr-10 text-[16px] font-semibold tracking-[-0.01em]">Let brands find you</h2>
      <p className="mt-1 text-sm text-warm-gray-600">Right now only brands you apply to see your profile. List it in the UGC creator directory and brands looking for creators can find you and invite you to apply to their jobs. Search engines like Google can show it too. Your email stays private.</p>
      {state === "failed" && <p role="alert" className="mt-2 text-sm text-error">We couldn’t list your profile. Please try again.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={list} disabled={state === "saving"} className={button}>{state === "saving" ? "Listing…" : "List my profile"}</button>
        <button type="button" onClick={dismiss} className="inline-flex min-h-10 items-center px-2 text-sm text-warm-gray-600 hover:underline">Not now</button>
      </div>
    </>}
  </section>;
}
