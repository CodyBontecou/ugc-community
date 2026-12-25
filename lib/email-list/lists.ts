// Browser-safe constants for the opt-in email lists (no database or server imports).
/** 'jobs': Monday jobs for creators. 'creators': available creators for brands. */
export const EMAIL_LISTS = ["jobs", "creators"] as const;
export type EmailList = (typeof EMAIL_LISTS)[number];
/** Where a sign-up happened. Stored on the row and sent to analytics, never with the address. */
export const EMAIL_SOURCES = ["feed", "hero", "empty", "job", "guide", "applied", "posted", "profile", "settings", "resubscribe", "alert", "popup"] as const;
export type EmailSource = (typeof EMAIL_SOURCES)[number];
/** The utm_campaign of every email we send with links to the site. Analytics records which one a visit came from. */
export const EMAIL_CAMPAIGNS = [
  "monday-jobs", "monday-jobs-spotlight", "monday-creators", "changelog", "job-alert", "invite",
  "creator-profile", "creator-showcase", "post-draft", "listing-live", "listing-rejected", "listing-results",
  "listing-closing", "new-applicants", "featured-renewal", "featured-ended",
] as const;
export type EmailCampaign = (typeof EMAIL_CAMPAIGNS)[number];
