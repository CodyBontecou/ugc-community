import * as z from "zod";
import { safeLink } from "./display";
import { submissionSchema, type Submission } from "./model";
import {
  CURRENCIES, PAY_UNITS, PAY_UNIT_LABELS, PLATFORMS, PLATFORM_LABELS, POSTED_FROM, POSTED_FROM_LABELS,
  SUBMIT_PAY_TYPES, USAGE_DURATIONS, USAGE_DURATION_LABELS, VIDEO_PERIODS, VIDEO_PERIOD_LABELS,
} from "./structured-terms";
import { MAX_NICHES, NICHES } from "./tags";
import { cadenceMismatch } from "./cadence";
import { LOGO_FILE } from "./company-logo-path";
import { exampleVideosSchema } from "./example-videos-schema";

/** Control characters (ESC, CR, BEL, C1, ...) and bidi overrides, which have no place in listing text. */
const SINGLE_LINE_BAD = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
const MULTI_LINE_BAD = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
const CONTROL_MESSAGE = "Remove control characters";
const plain = (max: number) => z.string().trim().max(max).refine(v => !SINGLE_LINE_BAD.test(v), CONTROL_MESSAGE);
const multiline = (max: number) =>
  z.string().transform(v => v.replace(/\r\n?/g, "\n")).pipe(z.string().trim().max(max).refine(v => !MULTI_LINE_BAD.test(v), CONTROL_MESSAGE));
const text = (max: number) => plain(max).min(1);
const notes = multiline(1000).default("");
const money = z.number().positive().max(10_000_000);
const link = (message: string) => text(2000).refine(value => Boolean(safeLink(value)), message);

/** What the /post-job form sends. Every term a creator needs is a field, not free text. */
export const structuredSubmissionSchema = z.object({
  contactEmail: z.email().max(254),
  company: text(160),
  companyWebsite: link("Enter your brand's website, starting with https://"),
  /** A logo this account uploaded (POST /api/job-board/company-logo), or empty for none. */
  companyLogo: z.union([z.string().regex(LOGO_FILE, "Upload your logo again"), z.literal("")]).optional(),
  title: text(200),
  description: multiline(12_000).refine(v => v.length > 0, "Required"),
  /** Up to 3 TikTok, Instagram, YouTube or Vimeo links that show the style the brand wants, each with an optional note. */
  exampleVideos: exampleVideosSchema,
  niches: z.array(z.enum(NICHES)).min(1, "Choose your brand's niche").max(MAX_NICHES, `Choose up to ${MAX_NICHES} niches`),
  pay: z.object({
    type: z.enum(SUBMIT_PAY_TYPES),
    amount: money.nullable().default(null),
    upTo: money.nullable().default(null),
    unit: z.enum(PAY_UNITS),
    currency: z.enum(CURRENCIES),
    commissionPercent: z.number().positive().max(100).nullable().default(null),
    variable: notes,
    notes,
  }),
  deliverables: z.object({
    videos: z.number().int().min(1).max(500),
    per: z.enum(VIDEO_PERIODS),
    minSeconds: z.number().int().min(1).max(600),
    maxSeconds: z.number().int().min(1).max(600),
    platforms: z.array(z.enum(PLATFORMS)).min(1, "Choose at least one platform").max(PLATFORMS.length),
    postedFrom: z.enum(POSTED_FROM),
    revisions: z.number().int().min(0).max(10),
    deliveryDays: z.number().int().min(1).max(365).nullable().default(null),
    notes,
  }),
  eligibility: z.object({
    worldwide: z.boolean(),
    countries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(60).default([]),
    minAge: z.number().int().min(13).max(99),
    languages: z.array(text(40)).min(1, "Add at least one language").max(10),
    notes,
  }),
  usage: z.object({
    organic: z.boolean(), paid: z.boolean(), whitelisting: z.boolean(), rawFootage: z.boolean(),
    duration: z.enum(USAGE_DURATIONS),
    exclusivityDays: z.number().int().min(1).max(3650).nullable().default(null),
    notes,
  }),
  // Quick apply (an application email) is the default; a link to the brand's own application page is the alternative.
  // At least one is required (checked below).
  applicationUrl: z.union([link("Use an HTTP or HTTPS application URL"), z.literal("")]).default(""),
  applicationEmail: z.union([z.email().max(254), z.literal("")]).optional(),
  closingAt: z.iso.datetime(),
}).superRefine((row, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  if (!row.applicationUrl && !row.applicationEmail) issue(["applicationEmail"], "Add the email where applications should go, or a link to your own application page");
  const { pay, deliverables, eligibility, usage } = row;
  if (["cash", "mixed"].includes(pay.type) && pay.amount === null) issue(["pay", "amount"], "Enter the guaranteed amount");
  if (!["cash", "mixed"].includes(pay.type) && pay.amount !== null) issue(["pay", "amount"], "Only guaranteed pay has a fixed amount; use \"up to\" for a ceiling");
  if (["mixed", "performance_only"].includes(pay.type) && pay.variable.length < 10) issue(["pay", "variable"], "Explain how the bonus or performance pay is earned");
  if (pay.type === "affiliate" && pay.commissionPercent === null) issue(["pay", "commissionPercent"], "Enter the commission rate");
  if (pay.type === "gifted_or_unpaid" && pay.notes.length < 5) issue(["pay", "notes"], "Say what product the creator receives");
  if (deliverables.minSeconds > deliverables.maxSeconds) issue(["deliverables", "maxSeconds"], "The longest length must be at least the shortest");
  if (!eligibility.worldwide && !eligibility.countries.length) issue(["eligibility", "countries"], "Choose the countries creators can apply from, or worldwide");
  const reuse = usage.organic || usage.paid || usage.whitelisting;
  if (reuse && usage.duration === "none") issue(["usage", "duration"], "Say how long the brand may use the content");
  if (!reuse && usage.duration !== "none") issue(["usage", "organic"], "Choose organic or paid usage, or no brand usage");
  if (new Date(row.closingAt).getTime() <= Date.now()) issue(["closingAt"], "Closing date must be in the future");
});
export type StructuredSubmission = z.infer<typeof structuredSubmissionSchema>;

const money$ = (value: number, currency: string) => `${currency} ${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
const sentence = (value: string) => value ? (/[.!?]$/.test(value) ? value : `${value}.`) : "";
const list = (items: string[]) => items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
function countryName(code: string) {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code; } catch { return code; }
}

/** The listing text creators read, written from the structured fields so every listing states the same terms. */
export function listingText(s: StructuredSubmission) {
  const { pay, deliverables: d, eligibility: e, usage: u } = s;
  const unit = PAY_UNIT_LABELS[pay.unit];
  const compensation = {
    cash: () => `${money$(pay.amount!, pay.currency)} ${unit}, guaranteed.`,
    mixed: () => `${money$(pay.amount!, pay.currency)} ${unit} guaranteed, plus ${pay.variable.replace(/\.$/, "")}.`,
    performance_only: () => join(pay.upTo ? `Up to ${money$(pay.upTo, pay.currency)} ${unit}, not guaranteed.` : "Not guaranteed.", sentence(pay.variable)),
    affiliate: () => join(`${pay.commissionPercent}% commission on sales.`, "No guaranteed pay.", sentence(pay.variable)),
    gifted_or_unpaid: () => "Product only, no cash pay.",
  }[pay.type]();
  const videos = `${d.videos} video${d.videos === 1 ? "" : "s"} ${VIDEO_PERIOD_LABELS[d.per]}`;
  const length = d.minSeconds === d.maxSeconds ? `${d.minSeconds} seconds` : `${d.minSeconds}–${d.maxSeconds} seconds`;
  const deliverables = [
    `${videos}, ${length} each, for ${list(d.platforms.map(p => PLATFORM_LABELS[p]))}.`,
    `${POSTED_FROM_LABELS[d.postedFrom]}.`,
    `${d.revisions === 0 ? "No" : d.revisions} round${d.revisions === 1 ? "" : "s"} of revisions.`,
    d.deliveryDays && `Delivered within ${d.deliveryDays} days.`,
    sentence(d.notes),
  ].filter(Boolean).join("\n");
  const eligibility = [
    e.worldwide ? "Open worldwide." : `Open to creators in ${list(e.countries.map(countryName))}.`,
    `Age ${e.minAge}+.`,
    `Language${e.languages.length === 1 ? "" : "s"}: ${e.languages.join(", ")}.`,
    sentence(e.notes),
  ].filter(Boolean).join("\n");
  const kinds = [u.organic && "organic posting on the brand's channels", u.paid && "paid ads", u.whitelisting && "whitelisting / Spark Ads"].filter(Boolean) as string[];
  const usageRights = [
    kinds.length ? `${capitalize(list(kinds))}, ${u.duration === "perpetual" ? "perpetual" : `for ${USAGE_DURATION_LABELS[u.duration]}`}.` : "No brand usage: the brand doesn't reuse the content.",
    u.rawFootage ? "Raw footage included." : "No raw footage required.",
    u.exclusivityDays ? `Exclusivity: ${u.exclusivityDays} days.` : "No exclusivity.",
    sentence(u.notes),
  ].filter(Boolean).join("\n");
  return {
    compensationType: pay.type,
    compensationText: join(compensation, sentence(pay.notes)),
    cashAmount: ["cash", "mixed"].includes(pay.type) ? pay.amount : null,
    deliverables, eligibility, usageRights,
  };
}

const REFERRAL_PARAM = /^(ref|refcode|ref_code|ref_id|referral|referral_code|referrer|aff|aff_id|affid|affiliate|affiliate_id|invite_code|fbclid|gclid|utm_.+)$/i;

/** Removes referral and tracking parameters so the listing never pays someone's referral code. */
export function stripReferral(value: string) {
  const url = new URL(value);
  const removed = [...url.searchParams.keys()].filter(key => REFERRAL_PARAM.test(key));
  for (const key of removed) url.searchParams.delete(key);
  return { url: url.href, removed: [...new Set(removed)] };
}

const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "mail.com", "yandex.com", "zoho.com"]);

/** example.co.uk and shop.example.com both become the registrable-looking base domain. */
export function baseDomain(host: string) {
  const labels = host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "").split(".");
  const take = labels.length > 2 && labels.at(-1)!.length === 2 && labels.at(-2)!.length <= 3 ? 3 : 2;
  return labels.slice(-take).join(".");
}
const emailDomain = (email: string) => email.split("@").pop()!.toLowerCase();

export type LinkCheck = "ok" | "missing" | "unverified";
export interface ReviewFlag { code: string; message: string }

/** Things a reviewer should know. None of them blocks a submission. */
export function reviewFlags(s: StructuredSubmission, context: { removedParams: string[]; link: LinkCheck; priorSubmissions: number }): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  const company = baseDomain(new URL(s.companyWebsite).hostname), contact = emailDomain(s.contactEmail);
  if (FREE_MAIL.has(contact)) flags.push({ code: "free_email_contact", message: `Contact email is on a free mail domain (${contact}), not the brand's domain.` });
  else if (baseDomain(contact) !== company) flags.push({ code: "contact_domain_mismatch", message: `Contact email domain (${contact}) differs from the brand website (${company}).` });
  if (s.applicationUrl && baseDomain(new URL(s.applicationUrl).hostname) !== company) flags.push({ code: "application_offsite", message: `Applications go to ${new URL(s.applicationUrl).hostname}, not the brand website (${company}).` });
  if (s.applicationEmail) {
    const domain = emailDomain(s.applicationEmail);
    if (FREE_MAIL.has(domain) || baseDomain(domain) !== company) flags.push({ code: "application_email_offsite", message: `Application email domain (${domain}) differs from the brand website (${company}).` });
  }
  if (context.removedParams.length) flags.push({ code: "referral_removed", message: `Removed referral/tracking parameters from the application link: ${context.removedParams.join(", ")}.` });
  if (context.link === "unverified") flags.push({ code: "link_unverified", message: "The application link couldn't be opened automatically (blocked, slow or an error page)." });
  const cadence = cadenceMismatch(s.description, s.deliverables.videos, s.deliverables.per);
  if (cadence) flags.push({ code: "cadence_mismatch", message: `${cadence} Check the deliverables and the pay per video.` });
  if (context.priorSubmissions > 0) flags.push({ code: "repeat_submitter", message: `${context.priorSubmissions} earlier submission${context.priorSubmissions === 1 ? "" : "s"} from this account or brand website.` });
  return flags;
}

/** Opens the application link once. Only a definite "not found" blocks; anything else is left to review. */
export async function checkApplicationLink(url: string, fetcher: typeof fetch = fetch): Promise<LinkCheck> {
  try {
    const response = await fetcher(url, { method: "GET", redirect: "follow", headers: { "user-agent": "ugc.community link check" }, signal: AbortSignal.timeout(6000) });
    await response.body?.cancel();
    if (response.status === 404 || response.status === 410) return "missing";
    return response.ok ? "ok" : "unverified";
  } catch { return "unverified"; }
}

/** The stored listing (the same shape reviewers and the feed already use) plus the structured extras. */
export function toStoredSubmission(s: StructuredSubmission, applicationUrl: string): Submission {
  return submissionSchema.parse({
    contactEmail: s.contactEmail, applicationEmail: s.applicationEmail || "",
    company: s.company, title: s.title, description: s.description,
    ...listingText(s), applicationUrl, closingAt: s.closingAt,
  });
}
