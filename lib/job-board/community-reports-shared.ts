/** Report reasons for community content (portfolio videos, testimonials, confirmation requests, profile images). Client-safe. */

export const COMMUNITY_REPORT_REASONS = {
  portfolio_item: {
    not_theirs: "It isn’t their work",
    unsafe: "Nudity, violence or other unsafe content",
    brand_permission: "Shows a brand’s work they weren’t allowed to share",
    spam: "Spam or a scam",
    other: "Something else",
  },
  testimonial: {
    never_wrote: "We never wrote this",
    offensive: "Offensive",
    other: "Something else",
  },
  collab_request: {
    unknown_creator: "We don’t know this creator",
    other: "Something else",
  },
  profile_images: {
    not_them: "It isn’t them, or it impersonates someone",
    unsafe: "Nudity, violence or other unsafe content",
    offensive: "Hateful or offensive",
    spam: "Spam or an ad",
    other: "Something else",
  },
} as const;

export type CommunitySubject = keyof typeof COMMUNITY_REPORT_REASONS;

export function reasonLabel(subject: CommunitySubject, reason: string) {
  return (COMMUNITY_REPORT_REASONS[subject] as Record<string, string>)[reason] ?? reason;
}
