import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { structuredInput } from "./fixtures/structured-submission";
import { baseDomain, checkApplicationLink, listingText, reviewFlags, stripReferral, structuredSubmissionSchema, type StructuredSubmission } from "./structured";
import { SubmissionError, submitStructuredJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";

const parse = (overrides: Record<string, unknown> = {}) => structuredSubmissionSchema.parse(structuredInput(overrides));
const issues = (overrides: Record<string, unknown>) => {
  const result = structuredSubmissionSchema.safeParse(structuredInput(overrides));
  return result.success ? [] : result.error.issues.map(issue => issue.path.join("."));
};
const base = structuredInput() as unknown as StructuredSubmission;
const pay = (p: Record<string, unknown>) => ({ pay: { ...base.pay, ...p } });

test("pay must match its type: guaranteed amounts, ceilings, commission and gifted product", () => {
  assert.deepEqual(issues(pay({ amount: null })), ["pay.amount"]);
  assert.deepEqual(issues(pay({ type: "performance_only", amount: 120, variable: "Paid per video delivered" })), ["pay.amount"]);
  assert.deepEqual(issues(pay({ type: "performance_only", amount: null, upTo: 120, variable: "" })), ["pay.variable"]);
  assert.deepEqual(issues(pay({ type: "affiliate", amount: null })), ["pay.commissionPercent"]);
  assert.deepEqual(issues(pay({ type: "gifted_or_unpaid", amount: null, notes: "" })), ["pay.notes"]);
  assert.deepEqual(issues(pay({ type: "mixed", variable: "" })), ["pay.variable"]);
});

test("deliverables, eligibility and usage must be complete and consistent", () => {
  assert.deepEqual(issues({ deliverables: { ...base.deliverables, minSeconds: 60, maxSeconds: 30 } }), ["deliverables.maxSeconds"]);
  assert.deepEqual(issues({ deliverables: { ...base.deliverables, platforms: [] } }), ["deliverables.platforms"]);
  assert.deepEqual(issues({ eligibility: { ...base.eligibility, countries: [] } }), ["eligibility.countries"]);
  assert.deepEqual(issues({ eligibility: { ...base.eligibility, worldwide: true, countries: [] } }), []);
  assert.deepEqual(issues({ usage: { ...base.usage, duration: "none" } }), ["usage.duration"]);
  assert.deepEqual(issues({ usage: { ...base.usage, organic: false, paid: false } }), ["usage.organic"]);
  assert.deepEqual(issues({ companyWebsite: "glowlab" }), ["companyWebsite"]);
  assert.deepEqual(issues({ closingAt: new Date(Date.now() - 1000).toISOString() }), ["closingAt"]);
});

test("listing text states every term the same way", () => {
  const text = listingText(parse());
  assert.equal(text.compensationType, "cash");
  assert.equal(text.cashAmount, 250);
  assert.equal(text.compensationText, "USD 250 per video, guaranteed. Paid within 14 days of approval.");
  assert.equal(text.deliverables, "3 videos in total, 15–30 seconds each, for TikTok and Instagram Reels.\nCreator delivers the files; the brand posts them.\n1 round of revisions.\nDelivered within 14 days.");
  assert.equal(text.eligibility, "Open to creators in United States and Canada.\nAge 18+.\nLanguage: English.");
  assert.equal(text.usageRights, "Organic posting on the brand's channels and paid ads, for 90 days.\nNo raw footage required.\nNo exclusivity.");
  const upTo = listingText(parse(pay({ type: "performance_only", amount: null, upTo: 120, unit: "per_week", variable: "Paid per video delivered" })));
  assert.equal(upTo.compensationText, "Up to USD 120 per week, not guaranteed. Paid per video delivered. Paid within 14 days of approval.");
  assert.equal(upTo.cashAmount, null);
  assert.equal(listingText(parse(pay({ type: "affiliate", amount: null, commissionPercent: 30, notes: "" }))).compensationText, "30% commission on sales. No guaranteed pay.");
  assert.match(listingText(parse({ usage: { ...base.usage, organic: false, paid: false, duration: "none" } })).usageRights, /^No brand usage/);
});

test("referral and tracking parameters are removed from application links", () => {
  assert.deepEqual(stripReferral("https://app.sideshift.app/jobs/abc?ref=xyz&utm_source=x&tab=apply"), { url: "https://app.sideshift.app/jobs/abc?tab=apply", removed: ["ref", "utm_source"] });
  assert.deepEqual(stripReferral("https://glowlab.com/apply"), { url: "https://glowlab.com/apply", removed: [] });
});

test("flags note what review should check, without blocking", () => {
  assert.equal(baseDomain("shop.glowlab.co.uk"), "glowlab.co.uk");
  assert.equal(baseDomain("www.glowlab.com"), "glowlab.com");
  assert.deepEqual(reviewFlags(parse(), { removedParams: [], link: "ok", priorSubmissions: 0 }), []);
  const codes = reviewFlags(parse({ contactEmail: "glowlab@gmail.com", applicationUrl: "https://forms.gle/abc", applicationEmail: "casting@agency.io" }), { removedParams: ["ref"], link: "unverified", priorSubmissions: 2 }).map(flag => flag.code);
  assert.deepEqual(codes, ["free_email_contact", "application_offsite", "application_email_offsite", "referral_removed", "link_unverified", "repeat_submitter"]);
  assert.deepEqual(reviewFlags(parse({ contactEmail: "alison@glowlab-marketing.com" }), { removedParams: [], link: "ok", priorSubmissions: 0 }).map(flag => flag.code), ["contact_domain_mismatch"]);
  const daily = reviewFlags(parse({ description: "Post 1-2 TikToks a day.", deliverables: { ...base.deliverables, videos: 4, per: "month" } }), { removedParams: [], link: "ok", priorSubmissions: 0 });
  assert.deepEqual(daily.map(flag => flag.code), ["cadence_mismatch"]);
  assert.match(daily[0].message, /4 videos per month/);
  assert.deepEqual(reviewFlags(parse({ description: "Post 1-2 TikToks a day.", deliverables: { ...base.deliverables, videos: 2, per: "day" } }), { removedParams: [], link: "ok", priorSubmissions: 0 }), []);
});

test("the link check blocks only a definite not-found", async () => {
  const reply = (status: number) => (async () => new Response("", { status })) as unknown as typeof fetch;
  assert.equal(await checkApplicationLink("https://glowlab.com", reply(200)), "ok");
  assert.equal(await checkApplicationLink("https://glowlab.com", reply(404)), "missing");
  assert.equal(await checkApplicationLink("https://glowlab.com", reply(403)), "unverified");
  assert.equal(await checkApplicationLink("https://glowlab.com", (async () => { throw new TypeError("network"); }) as unknown as typeof fetch), "unverified");
});

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<Pick<CloudflareEnv, "JOB_BOARD">>()).JOB_BOARD;
before(async () => {
  await applyJobBoardMigrations(db);
});
after(async () => { await mf.dispose(); });

test("a structured submission is saved pending with its terms, clean link and flags", async () => {
  const user = { id: "brand-account", email: "hiring@glowlab.com" };
  const id = await submitStructuredJob(db, parse({ applicationUrl: "https://glowlab.com/creators?ref=abc" }), user, async () => "ok");
  const row = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<Record<string, string>>();
  assert.ok(row);
  assert.equal(row.status, "pending_review");
  assert.equal(row.application_url, "https://glowlab.com/creators");
  assert.equal(row.company_website, "https://glowlab.com/");
  assert.equal(row.compensation_text, "USD 250 per video, guaranteed. Paid within 14 days of approval.");
  assert.equal(JSON.parse(row.submission_terms).deliverables.videos, 3);
  assert.equal(JSON.parse(row.submission_terms).contactEmail, undefined);
  assert.equal(row.applicant_countries, '["US","CA"]');
  assert.deepEqual(JSON.parse(row.review_flags).map((flag: { code: string }) => flag.code), ["referral_removed"]);
  const again = await submitStructuredJob(db, parse(), { id: "another-account", email: "x@glowlab.com" }, async () => "ok");
  const repeat = await db.prepare("SELECT review_flags FROM board_jobs WHERE id=?").bind(again).first<{ review_flags: string }>();
  const worldwide = await submitStructuredJob(db, parse({ eligibility: { ...base.eligibility, worldwide: true, countries: [] } }), user, async () => "ok");
  assert.equal((await db.prepare("SELECT applicant_countries FROM board_jobs WHERE id=?").bind(worldwide).first<{ applicant_countries: string | null }>())?.applicant_countries, null);
  assert.deepEqual(JSON.parse(repeat!.review_flags).map((flag: { code: string }) => flag.code), ["repeat_submitter"]);
  await assert.rejects(() => submitStructuredJob(db, parse(), user, async () => "missing"), SubmissionError);
});

test("quick apply needs no application page; a listing needs an application email or a page", () => {
  assert.deepEqual(issues({ applicationUrl: "", applicationEmail: "casting@glowlab.com" }), []);
  assert.deepEqual(issues({ applicationUrl: "", applicationEmail: "" }), ["applicationEmail"]);
  assert.deepEqual(issues({ applicationUrl: undefined, applicationEmail: "" }), ["applicationEmail"]);
  const flags = reviewFlags(parse({ applicationUrl: "", applicationEmail: "casting@glowlab.com" }), { removedParams: [], link: "ok", priorSubmissions: 0 });
  assert.deepEqual(flags.map(flag => flag.code), []);
});

test("a quick-apply listing without an application page is saved without a link check", async () => {
  let checked = 0;
  const id = await submitStructuredJob(db, parse({ applicationUrl: "", applicationEmail: "casting@glowlab.com" }), { id: "quick-apply-brand", email: "hiring@glowlab.com" }, async () => { checked++; return "missing"; });
  const row = await db.prepare("SELECT application_url, application_email, review_flags FROM board_jobs WHERE id=?").bind(id).first<Record<string, string>>();
  assert.equal(checked, 0);
  assert.equal(row?.application_url, "");
  assert.equal(row?.application_email, "casting@glowlab.com");
  // No link flags: there is no link (other tests' listings from the same brand site add a repeat-submitter flag).
  assert.deepEqual(JSON.parse(row!.review_flags).map((flag: { code: string }) => flag.code).filter((code: string) => code !== "repeat_submitter"), []);
});

test("control characters are rejected in listing text, newlines and tabs stay in multi-line fields", () => {
  const esc = "\u001b]52;c;eA==\u0007";
  assert.deepEqual(issues({ title: `Reels${esc}` }), ["title"]);
  assert.deepEqual(issues({ company: "Glow\rLab" }), ["company"]);
  assert.deepEqual(issues({ description: `Hello\u001b[2J` }), ["description"]);
  assert.deepEqual(issues({ description: "Hello‮world" }), ["description"]);
  assert.deepEqual(issues({ pay: { ...base.pay, notes: `x\u009b2J` } }), ["pay.notes"]);
  const ok = parse({ description: "Line one\r\nLine\ttwo\nLine three" });
  assert.equal(ok.description, "Line one\nLine\ttwo\nLine three");
});
