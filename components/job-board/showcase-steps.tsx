"use client";
import type { MouseEvent } from "react";
import { Check, Clapperboard, ImagePlus } from "lucide-react";

/** Where "Add a photo" goes. The query makes it a real page load when the kit isn't on the page yet (first save). */
export const PHOTO_STEP_HREF = "/apply-profile?step=photo#brand-kit-heading";
export const VIDEOS_STEP_HREF = "/dashboard/portfolio";
/** Directory cards show thumbnails from three videos up (see StandOut). */
export const VIDEO_GOAL = 3;

/** On /apply-profile with the kit already below the form: scroll to it instead of reloading the page. */
function toKit(event: MouseEvent<HTMLAnchorElement>) {
  const kit = document.getElementById("brand-kit-heading");
  if (!kit) return;
  event.preventDefault();
  kit.scrollIntoView({ behavior: "smooth", block: "start" });
  // Keyboard and screen reader users land on the kit too, not only the view.
  kit.setAttribute("tabindex", "-1");
  kit.focus({ preventScroll: true });
  history.replaceState(null, "", "#brand-kit-heading");
}

/**
 * "Get picked by brands": the photo and portfolio videos a saved profile is still missing, with a link to each.
 * Shown after saving the profile and beside the editor's preview, so creators find the kit and the portfolio
 * (they sit below the form and on another page). Renders nothing once both are done.
 */
export function ShowcaseSteps({ hasPhoto, videos, compact = false }: { hasPhoto: boolean; videos: number; compact?: boolean }) {
  const steps = [
    { id: "photo", done: hasPhoto, title: "Add a profile photo", body: "Puts a face to your applications and your directory card.", href: PHOTO_STEP_HREF, action: "Add a photo", icon: ImagePlus, onClick: toKit },
    { id: "videos", done: videos >= VIDEO_GOAL, title: `Add ${VIDEO_GOAL}+ of your best videos`, body: videos ? `You have ${videos}. Brands hire from work they can watch.` : "Paste TikTok, Instagram, YouTube or Vimeo links. Brands hire from work they can watch.", href: VIDEOS_STEP_HREF, action: videos ? "Add more videos" : "Add videos", icon: Clapperboard, onClick: undefined },
  ];
  if (steps.every(step => step.done)) return null;
  return <section aria-labelledby="showcase-steps" data-testid="showcase-steps" className={`rounded-[10px] border border-[#FFC2D2] bg-[#FFF7F4] dark:border-[#5A2A3A] dark:bg-[#2A1C18] ${compact ? "p-3.5" : "p-4"}`}>
    <h3 id="showcase-steps" className={`font-semibold text-warm-gray-900 ${compact ? "text-sm" : "text-[15px]"}`}>Get picked by brands</h3>
    <p className="mb-3 text-[13px] text-warm-gray-600">Profiles with a photo and real videos give brands something to choose from.</p>
    <ul className="flex flex-col gap-2">{steps.map(({ id, done, title, body, href, action, icon: Icon, onClick }) => <li key={id} className="flex items-start gap-3">
      <span aria-hidden="true" className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${done ? "bg-[#E9F8EE] text-[#0F6B33] dark:bg-[#12291D] dark:text-[#8FE0B5]" : "bg-surface text-warm-gray-700"}`}>{done ? <Check size={13} strokeWidth={3} /> : <Icon size={13} />}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-medium ${done ? "text-warm-gray-600" : "text-warm-gray-900"}`}>{title}<span className="sr-only">{done ? " (done)" : ""}</span></span>
        {!done && <span className="block text-[13px] text-warm-gray-600">{body}</span>}
        {!done && <a href={href} onClick={onClick} data-testid={`showcase-${id}`} className="mt-1.5 inline-flex h-9 items-center rounded-[8px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100">{action}</a>}
      </span>
    </li>)}</ul>
  </section>;
}
