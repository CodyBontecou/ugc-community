import { APPLICANT_STATUSES } from "@/lib/job-board/applicant-inbox-terms";
import * as z from "zod";
import { BROWSER_EVENTS, SOURCES, SESSION_COOKIE, analyticsPath } from "./browser";
import { EXPERIMENT } from "../experiments/experiment";
import { EMAIL_CAMPAIGNS, EMAIL_SOURCES } from "../email-list/lists";
import { CREATOR_PAGES, LISTING_PROMPTS } from "./browser";
export { CONSENT_KEY, REGION_KEY, OPT_IN_COUNTRIES, regionRule, SESSION_COOKIE, SESSION_SECONDS, RETENTION_DAYS, BROWSER_EVENTS, SERVER_EVENTS, SOURCES, analyticsPath, referralSource } from "./browser";
export type { Source, Device, BrowserEvent, ServerEvent, RegionRule, ConsentMode } from "./browser";

export const propertiesSchema = z.object({
  metric: z.enum(["LCP", "INP", "CLS", "FCP", "TTFB"]).optional(),
  value: z.number().finite().min(0).max(600000).optional(),
  sample: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  jobId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  destination: z.enum(["external", "email", "profile", "jobs", "post-job", "sign-in", "sign-up", "advertise", "other"]).optional(),
  form: z.enum(["search", "profile", "application", "job", "sign-in", "sign-up", "contact", "email"]).optional(),
  // form_error: the names of the fields that were invalid (field names only, never what was typed).
  fields: z.array(z.string().regex(/^[a-zA-Z0-9_.-]{1,60}$/)).max(20).optional(),
  // Which sign-up spot an email list sign-up came from (never the address).
  placement: z.enum(EMAIL_SOURCES).optional(),
  // page_view: which of our emails the link was in (its utm_campaign, only if it's one of ours). Never who it was sent to.
  email: z.enum(EMAIL_CAMPAIGNS).optional(),
  depth: z.union([z.literal(25), z.literal(50), z.literal(75), z.literal(100)]).optional(),
  seconds: z.number().int().min(0).max(60).optional(),
  hasQuery: z.boolean().optional(),
  pay: z.enum(["cash", "mixed", "gifted_or_unpaid", "affiliate", "performance_only", "unspecified", "other", "all"]).optional(),
  // No longer sent (listings have no source filter since December 2026); accepted so pages cached before then still record.
  source: z.enum(["external", "direct", "all"]).optional(),
  page: z.number().int().min(1).max(10000).optional(),
  // Listing events from a feed row or the Monday email: whether the listing showed as Featured there, and its
  // 1-based rank in the feed across pages (feed rows only). Says nothing about the visitor.
  featured: z.boolean().optional(),
  position: z.number().int().min(1).max(200000).optional(),
  // rail_impression / rail_click: which rail showed the card (the side rails or the narrow-screen strips). The card is a
  // paid listing when it has a jobId (featured: true) and the "+ Advertise" card otherwise (featured: false).
  rail: z.enum(["side", "strip"]).optional(),
  // creator_listed: which prompt the creator listed themselves from.
  prompt: z.enum(LISTING_PROMPTS).optional(),
  // creator_profile_view: the creator's public slug (shown in their profile URL; never an account ID) and which page.
  creator: z.string().regex(/^[a-z0-9-]{1,60}$/).optional(),
  creatorPage: z.enum(CREATOR_PAGES).optional(),
  // listing_tip: a tip on the post-job form (lib/job-board/listing-tips.ts), shown once per page or used.
  tip: z.enum(["base_pay", "pay_in_title"]).optional(),
  // featured_checkout, feature_offer_click: Boost (Featured + highlight + bump) rather than Featured alone.
  boost: z.boolean().optional(),
  // featured_checkout, feature_offer_view, feature_offer_click: renewing a feature that ran (or runs) on this listing, rather than featuring it for the first time.
  renew: z.boolean().optional(),
  // featured_checkout, feature_offer_click: a link-only listing kept the "applications to your inbox" switch on (featured.ts inboxOffer).
  inbox: z.boolean().optional(),
  // feature_offer_click: Featured was chosen on the post-job form, so submitting the job opened the checkout.
  onForm: z.boolean().optional(),
  action: z.enum(["shown", "used"]).optional(),
  // applicant_status_set: the label the poster chose (lib/job-board/applicant-inbox-terms.ts).
  applicantStatus: z.enum(APPLICANT_STATUSES).optional(),
}).strict();
export type EventProperties = z.infer<typeof propertiesSchema>;
export const eventSchema = z.object({
  id: z.uuid(), occurredAt: z.iso.datetime(), name: z.enum(BROWSER_EVENTS), path: z.string().max(300).refine(value => analyticsPath(value) !== null),
  properties: propertiesSchema.default({}),
}).strict().superRefine((event, ctx) => {
  if (event.name === "web_vital" && (!event.properties.metric || event.properties.value === undefined || !event.properties.sample || (event.properties.metric === "CLS" && event.properties.value > 100))) ctx.addIssue({ code: "custom", path: ["properties"], message: "A bounded metric, value and anonymous sample are required" });
  if ((event.name === "rail_impression" || event.name === "rail_click") && (!event.properties.rail || event.properties.featured === undefined || event.properties.featured !== Boolean(event.properties.jobId))) ctx.addIssue({ code: "custom", path: ["properties", "rail"], message: "Rail events require a rail, and a jobId exactly when the card is featured" });
  if (event.name === "creator_profile_view" && (!event.properties.creator || !event.properties.creatorPage)) ctx.addIssue({ code: "custom", path: ["properties", "creator"], message: "Creator profile views require the creator's public slug and page" });
  if (event.name === "listing_tip" && (!event.properties.tip || !event.properties.action)) ctx.addIssue({ code: "custom", path: ["properties", "tip"], message: "Listing tips require a tip and an action" });
  if ((event.name === "feature_offer_view" || event.name === "feature_offer_click") && (!event.properties.jobId || event.properties.renew === undefined)) ctx.addIssue({ code: "custom", path: ["properties", "jobId"], message: "Feature offer events require a job ID and whether it is a renewal" });
  if (event.name === "job_impression" && !event.properties.jobId) ctx.addIssue({ code: "custom", path: ["properties", "jobId"], message: "Listing impressions require a job ID" });
});
export const batchSchema = z.object({
  // "explicit": the visitor chose Allow analytics. "default": on by default where opt-in is not required.
  // Pages cached before default-on send `true`, which only ever meant explicit consent.
  consent: z.union([z.literal(true), z.enum(["explicit", "default"])]), sessionId: z.uuid(), source: z.enum(SOURCES),
  device: z.enum(["mobile", "tablet", "desktop"]), events: z.array(eventSchema).min(1).max(20),
  // Experiment arm the page was shown with (docs/experiments.md). Absent when not exposed.
  arm: z.enum(EXPERIMENT.arms).optional(),
}).strict();
export type EventBatch = z.infer<typeof batchSchema>;
const PASSIVE_EVENTS: ReadonlySet<string> = new Set(["page_view", "web_vital", "scroll_depth", "page_engagement"]);
/**
 * Just having the dashboard, the postings list or an applicant inbox open: signed-in brands run browsers on a timer that
 * reload them to look for new applicants (about 35% of all sessions, 2026-12-25 to 12-27, on the postings list; the same
 * on the other two on 12-28), from networks real visitors also use. A page view that came from one of our emails is a
 * person's click, so it is kept. Inbox opens are measured on the server (applicants_viewed), not from page views.
 */
const POLLED_PAGES: ReadonlySet<string> = new Set(["/dashboard", "/dashboard/postings", "/dashboard/postings/:id/applicants"]);
export function isDashboardPolling(event: EventBatch["events"][number]): boolean {
  return PASSIVE_EVENTS.has(event.name) && !event.properties.email && POLLED_PAGES.has(analyticsPath(event.path) ?? "");
}
export function reportDays(value: string | null | undefined): number {
  return [7, 30, 90].includes(Number(value)) ? Number(value) : 30;
}
/** The admin report also offers the last 24 hours (1 day); brand and creator reports keep 7, 30 and 90 days. */
export const ADMIN_REPORT_DAYS = [1, 7, 30, 90];
export function adminReportDays(value: string | null | undefined): number {
  return ADMIN_REPORT_DAYS.includes(Number(value)) ? Number(value) : 30;
}
/** The visitor's country from Cloudflare (the CF-IPCountry header, else request.cf.country). */
export function requestCountry(headers: Headers, cf?: { country?: unknown } | null): string | null {
  const value = headers.get("cf-ipcountry") || (typeof cf?.country === "string" ? cf.country : null);
  return value || null;
}
/**
 * Cloud and hosting networks: browsers here are crawlers and automation, not visitors. On 2026-12-08 a headless
 * Chrome from Tencent Cloud Singapore (AS132203) made ~135 one-page, zero-second "visits" in 40 minutes, rotating IPs
 * and Chrome versions, and ran our script, so the user-agent check could not catch it.
 * Consumer VPN and privacy-relay networks (Cloudflare WARP 13335, iCloud Private Relay, M247 and the like) are left
 * out on purpose: real people browse through them. The ASN is only compared here; it is never stored.
 */
export const HOSTING_ASNS: ReadonlySet<number> = new Set([
  132203, 45090, // Tencent Cloud
  45102, 37963, // Alibaba Cloud
  136907, 55990, // Huawei Cloud
  16509, 14618, // Amazon AWS
  396982, // Google Cloud
  8075, // Microsoft Azure
  31898, // Oracle Cloud
  14061, // DigitalOcean
  16276, // OVH
  24940, // Hetzner
  63949, // Akamai Linode
  20473, // Vultr
  51167, // Contabo
  212238, // Datacamp (crawler proxies)
]);
/** Cloudflare's `request.cf.asn`, as a number; null when unknown (local development). */
export function requestAsn(cf?: { asn?: unknown } | null): number | null {
  const asn = typeof cf?.asn === "number" ? cf.asn : Number(cf?.asn);
  return Number.isInteger(asn) && asn > 0 ? asn : null;
}
export function privacySignal(headers: Headers) {
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1";
}
export function sessionCookie(headers: Headers): string | null {
  const value = headers.get("cookie")?.split(";").map(item => item.trim()).find(item => item.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  return value && z.uuid().safeParse(value).success ? value : null;
}
