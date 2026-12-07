// Browser-safe options for the structured brand submission form.
export const SUBMIT_PAY_TYPES = ["cash", "mixed", "performance_only", "affiliate", "gifted_or_unpaid"] as const;
export const PAY_UNITS = ["per_video", "per_week", "per_month", "per_campaign"] as const;
export const PAY_UNIT_LABELS: Record<(typeof PAY_UNITS)[number], string> = { per_video: "per video", per_week: "per week", per_month: "per month", per_campaign: "for the campaign" };
export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD"] as const;
export const VIDEO_PERIODS = ["campaign", "day", "week", "month"] as const;
export const VIDEO_PERIOD_LABELS: Record<(typeof VIDEO_PERIODS)[number], string> = { campaign: "in total", day: "per day", week: "per week", month: "per month" };
export const PLATFORMS = ["tiktok", "instagram", "youtube", "other"] as const;
export const PLATFORM_LABELS: Record<(typeof PLATFORMS)[number], string> = { tiktok: "TikTok", instagram: "Instagram Reels", youtube: "YouTube Shorts", other: "Other" };
export const POSTED_FROM = ["delivered_only", "creator_account", "new_campaign_account", "brand_account"] as const;
export const POSTED_FROM_LABELS: Record<(typeof POSTED_FROM)[number], string> = {
  delivered_only: "Creator delivers the files; the brand posts them",
  creator_account: "Creator posts on their own account",
  new_campaign_account: "Creator posts from a new account set up for the campaign",
  brand_account: "Posted on the brand's own accounts",
};
export const USAGE_DURATIONS = ["none", "30d", "90d", "6m", "12m", "perpetual"] as const;
export const USAGE_DURATION_LABELS: Record<(typeof USAGE_DURATIONS)[number], string> = { none: "No brand usage", "30d": "30 days", "90d": "90 days", "6m": "6 months", "12m": "12 months", perpetual: "Perpetual" };
export const COMMON_COUNTRIES = ["US", "CA", "GB", "AU", "NZ", "IE", "DE", "FR", "ES", "IT", "NL", "MX", "BR", "IN", "PH"] as const;
