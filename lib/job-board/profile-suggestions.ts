// Jobs to suggest on the "Profile saved" screen of /apply-profile, so a creator who made a profile without a job in
// mind has somewhere to go next (12-09: two of three new profiles left there without opening a single job).
// Browser-safe: the editor ranks the candidates once the creator's niches are saved. The query is in profile-suggestions-store.ts.
import { NICHES } from "./tags";

export interface SuggestedJob {
  id: string; company: string; title: string; compensation_type: string; pay_per_video_usd: number | null;
  tags: string[];
  /** Applies with the saved profile on ugc.community (the listing has an application email). */
  quick: boolean;
  featured: boolean;
}

/** The board's niche tags named in a profile's free-text niches ("Beauty, skincare & GRWM" → ["beauty"]). */
export function profileNiches(text: string): string[] {
  const lower = text.toLowerCase();
  return NICHES.filter(niche => new RegExp(`\\b${niche}\\b`).test(lower));
}

/** The best few for this creator: most shared niches, then quick apply, then featured, then the feed's own order. */
export function pickSuggestions(candidates: readonly SuggestedJob[], nichesText: string, limit = 3): SuggestedJob[] {
  const niches = new Set(profileNiches(nichesText));
  return candidates
    .map((job, order) => ({ job, order, shared: job.tags.filter(tag => niches.has(tag)).length }))
    .sort((a, b) => b.shared - a.shared || Number(b.job.quick) - Number(a.job.quick) || Number(b.job.featured) - Number(a.job.featured) || a.order - b.order)
    .slice(0, limit)
    .map(item => item.job);
}
