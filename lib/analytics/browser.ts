import tutorialPaths from "@/content/tutorial-paths.generated.json";

const publicTutorialPaths = new Set(tutorialPaths);

// Browser-safe analytics contracts; validation stays on the server.
export const CONSENT_KEY = "ugc.analytics.consent";
// Whether this visitor's country requires opt-in, as answered by /api/analytics/region for this tab.
export const REGION_KEY = "ugc.analytics.region";
export type RegionRule = "opt-in" | "opt-out";
export type ConsentMode = "explicit" | "default";
// EEA, United Kingdom and Switzerland keep the opt-in prompt. Everywhere else analytics is on unless
// the visitor declines or sends Do Not Track / Global Privacy Control.
export const OPT_IN_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO", "GB", "CH", "GG", "JE", "IM", "GI", "AX", "GF", "GP", "MQ", "YT", "RE", "MF",
]);
/** Unknown, missing, Tor ("T1") and unassigned ("XX") countries fall back to opt-in. */
export function regionRule(country: string | null | undefined): RegionRule {
  const code = country?.trim().toUpperCase();
  return !code || !/^[A-Z]{2}$/.test(code) || code === "XX" || OPT_IN_COUNTRIES.has(code) ? "opt-in" : "opt-out";
}
export const SESSION_COOKIE = "ugc_analytics_session";
export const SESSION_SECONDS = 30 * 60;
export const RETENTION_DAYS = 90;
export const BROWSER_EVENTS = [
  "web_vital", "page_view", "page_engagement", "scroll_depth", "job_impression", "job_brief_open", "apply_click",
  "source_click", "navigation_click", "form_start", "form_submit", "form_error",
  "job_search", "profile_draft", "application_preview", "rail_impression", "rail_click", "creator_profile_view", "listing_tip",
] as const;
export const SERVER_EVENTS = ["profile_saved", "application_sent", "job_submitted", "email_subscribed", "creator_listed"] as const;
/** Where a creator turned on the directory listing from (the `prompt` property of `creator_listed`). */
export const LISTING_PROMPTS = ["profile", "portfolio", "applied"] as const;
export const SOURCES = ["direct", "internal", "chatgpt", "perplexity", "claude", "copilot", "gemini", "google", "bing", "social", "email", "other"] as const;
export type Source = typeof SOURCES[number];
export type Device = "mobile" | "tablet" | "desktop";
export type BrowserEvent = typeof BROWSER_EVENTS[number];
export type ServerEvent = typeof SERVER_EVENTS[number];

/** Which page of a public creator profile (/ugc-creators/<slug>...), the `creatorPage` of `creator_profile_view`. */
export const CREATOR_PAGES = ["profile", "kit", "availability"] as const;
export type CreatorPage = typeof CREATOR_PAGES[number];
const CREATOR_ROUTES = new Map<CreatorPage, string>([["profile", "/ugc-creators/:slug"], ["kit", "/ugc-creators/:slug/kit"], ["availability", "/ugc-creators/:slug/availability"]]);
/** A public creator profile page: the creator's public slug (already in the URL, never an account ID) and which page. */
export function creatorProfilePage(value: string): { slug: string; page: CreatorPage } | null {
  const match = value.split(/[?#]/)[0].replace(/\/$/, "").match(/^\/ugc-creators\/([a-z0-9-]{1,60})(?:\/(kit|availability))?$/);
  return match ? { slug: match[1], page: (match[2] as CreatorPage | undefined) || "profile" } : null;
}
const ROUTE_TEMPLATES = new Set(["/jobs/:id", "/jobs/:id/apply", "/creator-profile/:id", "/guide/:slug", "/docs/:slug", ...CREATOR_ROUTES.values()]);
// An allowlist of route templates prevents tokens, usernames, and share IDs being stored.
export function analyticsPath(value: string): string | null {
  const path = value.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  // Already a template: the browser normalizes before sending and the server checks the same value again.
  if (ROUTE_TEMPLATES.has(path)) return path;
  if (path === "/tutorials" || publicTutorialPaths.has(path)) return path;
  if (["/", "/jobs", "/post-job", "/apply-profile", "/sign-in", "/sign-up", "/about", "/contact", "/guide", "/docs", "/database", "/privacy", "/terms", "/dashboard", "/dashboard/settings"].includes(path)) return path;
  if (/^\/jobs\/[^/]+\/apply$/.test(path)) return "/jobs/:id/apply";
  if (/^\/jobs\/[a-zA-Z0-9-]+$/.test(path) && path !== "/jobs/sitemap.xml") return "/jobs/:id";
  if (/^\/creator-profile\/[^/]+$/.test(path)) return "/creator-profile/:id";
  if (path === "/ugc-creators") return path;
  const creator = creatorProfilePage(path);
  if (creator) return CREATOR_ROUTES.get(creator.page)!;
  if (/^\/(guide|docs)\/[a-z0-9-]+$/.test(path)) return `/${path.split("/")[1]}/:slug`;
  return null;
}
// utm_source values our own links use: emails and job alerts (lib/email-list, lib/job-board/alerts.ts) and the
// social channels (lib/job-board/social.ts). Email apps rarely send a referrer, and webmail sends its own host.
const OWN_CAMPAIGNS: Record<string, Source> = { email: "email", newsletter: "email", discord: "social", telegram: "social", bluesky: "social", x: "social", twitter: "social", reddit: "social", instagram: "social", tiktok: "social", linkedin: "social", facebook: "social", social: "social" };
const AI_CAMPAIGNS: Record<string, Source> = { "chatgpt.com": "chatgpt", chatgpt: "chatgpt", "perplexity.ai": "perplexity", perplexity: "perplexity", "claude.ai": "claude", claude: "claude", "copilot.microsoft.com": "copilot", copilot: "copilot", "gemini.google.com": "gemini", gemini: "gemini" };
const SOCIAL_HOSTS = ["instagram.com", "tiktok.com", "youtube.com", "reddit.com", "facebook.com", "linkedin.com", "twitter.com", "x.com", "t.co", "threads.net", "pinterest.com", "discord.com", "discord.gg", "discordapp.com", "t.me", "telegram.org", "bsky.app"];
// Coming back from our own "Sign in with Google" sends accounts.google.com as the referrer: that's our sign-in flow,
// not a Google search, so it counts as internal.
const SIGN_IN_HOSTS = ["accounts.google.com"];
const WEBMAIL_HOSTS = ["mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com", "mail.yahoo.com", "mail.proton.me", "mail.aol.com", "icloud.com"];

/** A coarse label for where a session came from; never the referrer or query itself. */
export function referralSource(referrer: string, origin: string, landingUrl?: string): Source {
  let campaign: string | undefined, medium: string | undefined;
  try {
    const landing = new URL(landingUrl || origin);
    if (landing.origin === origin) {
      campaign = landing.searchParams.get("utm_source")?.toLowerCase();
      medium = landing.searchParams.get("utm_medium")?.toLowerCase();
    }
  } catch { /* No usable attribution. */ }
  // Our own email and social links are labeled even when a referrer exists (webmail would otherwise read as Google).
  if (campaign && Object.hasOwn(OWN_CAMPAIGNS, campaign)) return OWN_CAMPAIGNS[campaign];
  if (medium === "email") return "email";
  if (!referrer) {
    // UTM tags are reported attribution, not proof of an AI visit.
    return campaign && Object.hasOwn(AI_CAMPAIGNS, campaign) ? AI_CAMPAIGNS[campaign] : medium === "social" ? "social" : "direct";
  }
  try {
    const url = new URL(referrer);
    if (url.origin === origin) return "internal";
    const host = url.hostname.toLowerCase();
    const matches = (domains: string[]) => domains.some(domain => host === domain || host.endsWith(`.${domain}`));
    if (matches(["chatgpt.com", "chat.openai.com"])) return "chatgpt";
    if (matches(["perplexity.ai"])) return "perplexity";
    if (matches(["claude.ai"])) return "claude";
    if (matches(["copilot.microsoft.com"])) return "copilot";
    if (matches(["gemini.google.com"])) return "gemini";
    if (matches(SIGN_IN_HOSTS)) return "internal";
    if (matches(WEBMAIL_HOSTS)) return "email";
    if (matches(["google.com"])) return "google";
    if (matches(["bing.com"])) return "bing";
    if (matches(SOCIAL_HOSTS)) return "social";
    return "other";
  } catch { return "other"; }
}

export type { EventProperties, EventBatch } from "./model";
