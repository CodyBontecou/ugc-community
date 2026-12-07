// Browser-safe constants for the opt-in email lists (no database or server imports).
/** 'jobs': Monday jobs for creators. 'creators': available creators for brands. */
export const EMAIL_LISTS = ["jobs", "creators"] as const;
export type EmailList = (typeof EMAIL_LISTS)[number];
/** Where a sign-up happened. Stored on the row and sent to analytics, never with the address. */
export const EMAIL_SOURCES = ["feed", "hero", "empty", "job", "guide", "applied", "posted", "profile", "settings", "resubscribe", "alert", "popup"] as const;
export type EmailSource = (typeof EMAIL_SOURCES)[number];
