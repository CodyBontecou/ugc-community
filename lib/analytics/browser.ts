import tutorialPaths from "@/content/tutorial-paths.generated.json";
import { EMAIL_CAMPAIGNS, type EmailCampaign } from "../email-list/lists";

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
  "feature_offer_view", "feature_offer_click",
] as const;
// feature_offer_view: a poster had the Featured/Boost or renew offer for a listing in front of them (the post-job success
// screen, or the offer opened on /dashboard/postings; the path says which), once per listing and page. feature_offer_click:
// they pressed its checkout button (properties: jobId, renew, and boost for a first feature). featured_checkout (server)
// follows when Stripe Checkout actually opened.
// applicants_viewed: a listing's poster first opened its applicant inbox with new applications in it (jobId); applicant_status_set: they labelled one, in the inbox or from the application email (jobId, status; the path says which).
// featured_checkout: a brand opened Stripe Checkout for Featured or Boost (properties: jobId, boost, renew). Paid or not.
export const SERVER_EVENTS = ["profile_saved", "application_sent", "application_draft_saved", "application_confirmed", "job_submitted", "email_subscribed", "creator_listed", "featured_checkout", "applicants_viewed", "applicant_status_set"] as const;
/** Where a creator turned on the directory listing from (the `prompt` property of `creator_listed`). */
export const LISTING_PROMPTS = ["profile", "portfolio", "applied", "analytics"] as const;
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
// Every page the app serves (app/**/page.tsx; lib/analytics/routes.test.ts checks none is missing), except
// /dashboard/admin/*: admin accounts are never recorded. Dynamic segments become templates, so IDs, share IDs and
// tokens in paths are never stored; queries and fragments are always dropped.
const STATIC_PATHS = new Set([
  "/", "/jobs", "/post-job", "/apply-profile", "/apply-profile/availability", "/sign-in", "/sign-up", "/about", "/contact",
  "/guide", "/docs", "/database", "/privacy", "/terms", "/tutorials", "/ugc-creators", "/ugc-jobs", "/advertise", "/alerts",
  "/changelog", "/listing-report", "/applicant-status", "/account-suspended", "/auth/error",
  "/dashboard", "/dashboard/settings", "/dashboard/jobs", "/dashboard/postings", "/dashboard/portfolio", "/dashboard/saved",
  "/dashboard/verified", "/dashboard/analytics", "/dashboard/analytics/example",
  "/email/check-inbox", "/email/confirmed", "/email/creator-tips", "/email/invites", "/email/listing-reminders",
  "/email/listing-results", "/email/confirm-listing-email", "/email/unsubscribe",
]);
// [pattern, template], first match wins. Templates are also accepted as-is (the browser normalizes before sending
// and the server checks the same value again).
const DYNAMIC_ROUTES: [RegExp, string][] = [
  [/^\/jobs\/[^/]+\/apply$/, "/jobs/:id/apply"],
  [/^\/jobs\/[^/]+\/apply\/confirm$/, "/jobs/:id/apply/confirm"],
  [/^\/jobs\/[a-zA-Z0-9-]+$/, "/jobs/:id"], // Not /jobs/sitemap.xml: the dot never matches.
  [/^\/creator-profile\/[^/]+\/availability$/, "/creator-profile/:id/availability"],
  [/^\/creator-profile\/[^/]+$/, "/creator-profile/:id"],
  [/^\/applications\/[^/]+\/profile$/, "/applications/:id/profile"],
  [/^\/collabs\/confirm\/[^/]+$/, "/collabs/confirm/:token"],
  [/^\/companies\/[a-z0-9-]{1,100}$/, "/companies/:slug"],
  [/^\/ugc-jobs\/[a-z0-9-]{1,60}$/, "/ugc-jobs/:tag"],
  [/^\/dashboard\/jobs\/[^/]+$/, "/dashboard/jobs/:id"],
  [/^\/dashboard\/postings\/[^/]+\/applicants$/, "/dashboard/postings/:id/applicants"],
  [/^\/guide\/[a-z0-9-]+$/, "/guide/:slug"],
  [/^\/docs\/[a-z0-9-]+$/, "/docs/:slug"],
];
const ROUTE_TEMPLATES = new Set([...DYNAMIC_ROUTES.map(([, template]) => template), ...CREATOR_ROUTES.values()]);
// An allowlist of route templates prevents tokens, usernames, and share IDs being stored.
export function analyticsPath(value: string): string | null {
  const path = value.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  if (ROUTE_TEMPLATES.has(path) || STATIC_PATHS.has(path) || publicTutorialPaths.has(path)) return path;
  const creator = creatorProfilePage(path);
  if (creator) return CREATOR_ROUTES.get(creator.page)!;
  return DYNAMIC_ROUTES.find(([pattern]) => pattern.test(path))?.[1] ?? null;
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

/** Which of our emails a landing URL's query came from, or undefined. */
export function emailCampaign(query: string): EmailCampaign | undefined {
  const search = new URLSearchParams(query);
  return search.get("utm_medium") === "email" ? EMAIL_CAMPAIGNS.find(name => name === search.get("utm_campaign")) : undefined;
}

export type { EventProperties, EventBatch } from "./model";
