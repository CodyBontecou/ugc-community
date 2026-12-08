"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";

/**
 * "Make your profile stand out" (design "A new creator's profile"): the steps after the basic profile. It goes
 * away when all are done, or when the creator dismisses it (remembered in this browser).
 */
export function StandOut({ searchable, videos, hasRates, verified, hasPhoto }: { searchable: boolean; videos: number; hasRates: boolean; verified: number; hasPhoto: boolean }) {
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => { setDismissed(localStorage.getItem("ugc-stand-out-dismissed") === "1"); }, []);
  const steps = [
    { title: "Profile basics", body: "Done", done: true, href: null, action: null },
    { title: "Add a profile photo", body: hasPhoto ? "Done" : "Puts a face to your applications and directory card.", done: hasPhoto, href: "/apply-profile?step=photo#brand-kit-heading", action: "Add a photo" },
    { title: "Searchable by brands", body: searchable ? "Listed in the directory" : "Turn on search so brands can find you in the directory.", done: searchable, href: "/apply-profile", action: "Turn on" },
    { title: "Add at least 3 videos", body: videos >= 3 ? `You have ${videos}.` : `You have ${videos}. Profiles with 3+ videos show thumbnails in the directory.`, done: videos >= 3, href: "/dashboard/portfolio", action: "Add a video" },
    { title: "Set your rates", body: hasRates ? "Saved. Change who sees them on your portfolio page." : "Even if only brands you apply to see them.", done: hasRates, href: "/dashboard/portfolio#rates-heading", action: "Set rates" },
    { title: "Get your first verified job", body: "Apply through ugc.community. Once a brand hires you, ask them to confirm.", done: verified > 0, href: "/jobs", action: "Browse jobs" },
  ];
  const doneCount = steps.filter(step => step.done).length;
  if (dismissed || doneCount === steps.length) return null;
  const next = steps.findIndex(step => !step.done);
  return <section aria-labelledby="stand-out" className="relative mb-6 rounded-[12px] border border-field-line bg-surface p-6">
    <button type="button" onClick={() => { localStorage.setItem("ugc-stand-out-dismissed", "1"); setDismissed(true); }} className="absolute right-3 top-3 inline-flex size-9 items-center justify-center rounded-full text-warm-gray-500 hover:bg-peach-100" aria-label="Dismiss"><X size={16} /></button>
    <h2 id="stand-out" className="mb-1 pr-10 text-[20px] tracking-[-0.02em]">Make your profile stand out</h2>
    <p className="mb-4 text-sm text-warm-gray-600">Brands filter by format and verified work. These help them find you. <span className="font-mono">{doneCount} of {steps.length}</span> done</p>
    <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{steps.map((step, index) => <li key={step.title} className={`flex gap-3 rounded-[10px] border p-3.5 ${step.done ? "border-field-line bg-warm-white" : index === next ? "border-[#FFC2D2] dark:border-[#5A3A44]" : "border-field-line"}`}>
      <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs ${step.done ? "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]" : "bg-peach-100 text-warm-gray-600"}`}>{step.done ? <Check size={13} strokeWidth={3} /> : index + 1}</span>
      <span className="flex min-w-0 flex-col gap-2">
        <span><span className={`block text-sm font-semibold ${step.done ? "text-warm-gray-600" : "text-warm-gray-900"}`}>{step.title}<span className="sr-only">{step.done ? " (done)" : ""}</span></span>
          <span className="block text-[13px] text-warm-gray-600">{step.body}</span></span>
        {!step.done && step.href && <Link href={step.href} className="inline-flex h-9 items-center self-start rounded-[8px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100">{step.action}</Link>}
      </span>
    </li>)}</ol>
  </section>;
}
