import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { structuredInput } from "./fixtures/structured-submission";
import { structuredSubmissionSchema } from "./structured";
import { reviewJob, submitStructuredJob } from "./store";
import { companyPage } from "./companies";
import { publicJob } from "./job-page";
import { listBoardJobs } from "./search";
import { relistDraft } from "./listing-actions";
import { LOGO_FILE, LOGO_LIMITS, companyLogoPath, lastCompanyLogo, ownsCompanyLogo, serveCompanyLogo, uploadCompanyLogo, withdrawCompanyLogo } from "./company-logos";
import { jobPostingData } from "@/lib/seo/job-posting";
import type { BoardJob } from "./model";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const { JOB_BOARD: db, CREATOR_MEDIA: bucket } = await mf.getBindings<Pick<CloudflareEnv, "JOB_BOARD" | "CREATOR_MEDIA">>();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const bytes = (base64: string) => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
const PNG = bytes("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==");
const GIF = bytes("R0lGODlhAQABAAAAACw=");
const SVG = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`);
const future = new Date(Date.now() + 14 * 86400_000).toISOString();
const submit = (userId: string, overrides: Record<string, unknown> = {}) =>
  submitStructuredJob(db, structuredSubmissionSchema.parse(structuredInput(overrides)), { id: userId, email: "brand@glowlab.com" }, async () => "ok");
const job = (id: string) => db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
async function publish(id: string, extra: { removeLogo?: boolean } = {}) {
  const row = (await job(id))!;
  await reviewJob(db, { id, expectedUpdatedAt: row.updated_at, action: "publish", company: row.company, title: row.title, description: row.description,
    compensationType: row.compensation_type, compensationText: row.compensation_text, cashAmount: row.cash_amount, deliverables: row.deliverables,
    eligibility: row.eligibility, usageRights: row.usage_rights, applicationUrl: row.application_url, closingAt: future, campaignKey: `campaign-${id}`,
    notes: "", verified: true, ...extra });
}

test("logos are PNG, JPEG or WebP under 1 MB, stored under the uploader's account", async () => {
  await assert.rejects(() => uploadCompanyLogo(db, bucket, "u-types", SVG), /PNG, JPEG or WebP/);
  await assert.rejects(() => uploadCompanyLogo(db, bucket, "u-types", GIF), /PNG, JPEG or WebP/);
  await assert.rejects(() => uploadCompanyLogo(db, bucket, "u-types", new Uint8Array(LOGO_LIMITS.maxBytes + 1)), /up to 1 MB/);
  const file = await uploadCompanyLogo(db, bucket, "u-types", PNG);
  assert.match(file, LOGO_FILE);
  assert.ok(await bucket.get(`company-logos/${file}`));
  assert.equal(await ownsCompanyLogo(db, "u-types", file), true);
  assert.equal(await ownsCompanyLogo(db, "someone-else", file), false);
  const served = await serveCompanyLogo(bucket, file);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");
  assert.equal(served.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await serveCompanyLogo(bucket, "../space-media/x.png")).status, 404);
  assert.equal(companyLogoPath(file), `/company-logos/${file}`);
  assert.equal(companyLogoPath("javascript:alert(1)"), null);
});

test("an account can upload a limited number of logos a day", async () => {
  const now = Date.now();
  for (let i = 0; i < LOGO_LIMITS.perDay; i++) await uploadCompanyLogo(db, bucket, "u-cap", PNG, now);
  await assert.rejects(() => uploadCompanyLogo(db, bucket, "u-cap", PNG, now), /Try again tomorrow/);
  await uploadCompanyLogo(db, bucket, "u-cap", PNG, now + 86_400_001);
});

test("a listing keeps its poster's own logo and drops anyone else's", async () => {
  const mine = await uploadCompanyLogo(db, bucket, "u-owner", PNG);
  const theirs = await uploadCompanyLogo(db, bucket, "u-other", PNG);
  assert.equal((await job(await submit("u-owner", { companyLogo: mine })))?.company_logo, mine);
  assert.equal((await job(await submit("u-owner", { companyLogo: theirs })))?.company_logo, null);
  assert.equal((await job(await submit("u-owner", { companyLogo: "" })))?.company_logo, null);
  assert.equal(structuredSubmissionSchema.safeParse(structuredInput({ companyLogo: "../../etc/passwd.png" })).success, false);
});

test("a listing sent back for changes takes the logo from the resubmitted form", async () => {
  const user = { id: "u-resubmit", email: "brand@glowlab.com" };
  const first = await uploadCompanyLogo(db, bucket, user.id, PNG), second = await uploadCompanyLogo(db, bucket, user.id, PNG);
  const theirs = await uploadCompanyLogo(db, bucket, "u-not-them", PNG);
  const resubmit = async (id: string, companyLogo: string) => {
    const row = (await job(id))!;
    await reviewJob(db, { id, expectedUpdatedAt: row.updated_at, action: "clarify", company: row.company, title: row.title, description: row.description,
      compensationType: row.compensation_type, compensationText: row.compensation_text, cashAmount: row.cash_amount, deliverables: row.deliverables,
      eligibility: row.eligibility, usageRights: row.usage_rights, applicationUrl: row.application_url, closingAt: future, campaignKey: "", notes: "",
      verified: false, actor: "admin:test", questions: [{ field: "general", message: "Which product is this for?" }] });
    await submitStructuredJob(db, structuredSubmissionSchema.parse(structuredInput({ companyLogo })), user, async () => "ok", id);
    return (await job(id))!;
  };
  const post = () => submitStructuredJob(db, structuredSubmissionSchema.parse(structuredInput({ companyLogo: first })), user, async () => "ok");
  const changed = await resubmit(await post(), second);
  assert.equal(changed.status, "pending_review");
  assert.equal(changed.company_logo, second);
  assert.equal((await resubmit(await post(), theirs)).company_logo, null, "another account's logo is dropped on resubmission too");
});

test("the next listing for the same company starts with the last logo; posting it again keeps it", async () => {
  const first = await uploadCompanyLogo(db, bucket, "u-prefill", PNG);
  const second = await uploadCompanyLogo(db, bucket, "u-prefill", PNG);
  await submit("u-prefill", { company: "Glow Lab Co.", companyLogo: first });
  await new Promise(resolve => setTimeout(resolve, 5));
  const latest = await submit("u-prefill", { company: "Glow Lab Co.", companyLogo: second });
  assert.equal(await lastCompanyLogo(db, "u-prefill", "glow lab co"), second);
  assert.equal(await lastCompanyLogo(db, "u-prefill", "Another Brand"), null);
  assert.equal(await lastCompanyLogo(db, "u-stranger", "Glow Lab Co."), null);
  assert.deepEqual((await relistDraft(db, latest, "u-prefill"))?.find(([name]) => name === "companyLogo"), ["companyLogo", second]);
});

test("published listings show the logo; the company page uses the latest one; review can remove it", async () => {
  const older = await uploadCompanyLogo(db, bucket, "u-page", PNG);
  const newer = await uploadCompanyLogo(db, bucket, "u-page", PNG);
  const a = await submit("u-page", { company: "Sunny Logo Co", companyLogo: older });
  await publish(a);
  await new Promise(resolve => setTimeout(resolve, 5));
  const b = await submit("u-page", { company: "Sunny Logo Co", companyLogo: newer });
  await publish(b);
  const page = await companyPage(db, "sunny-logo-co");
  assert.equal(page?.logo, newer);
  assert.equal((await publicJob(db, a))?.company_logo, older);
  const feed = await listBoardJobs(db, { q: "", pay: "", page: 1 });
  assert.equal(feed.jobs.find(row => row.id === b)?.company_logo, newer);

  // Re-reviewing without asking keeps the logo; "remove" takes it off.
  await publish(b);
  assert.equal((await job(b))?.company_logo, newer);
  await publish(b, { removeLogo: true });
  assert.equal((await job(b))?.company_logo, null);
  assert.equal((await companyPage(db, "sunny-logo-co"))?.logo, older);
});

test("a logo an admin removes comes off every listing, can't be reattached and is no longer served", async () => {
  const file = await uploadCompanyLogo(db, bucket, "u-withdraw", PNG);
  const a = await submit("u-withdraw", { company: "Withdrawn Co", companyLogo: file });
  await publish(a);
  const b = await submit("u-withdraw", { company: "Withdrawn Co", companyLogo: file });
  const row = (await job(b))!;
  const { removedLogo } = await reviewJob(db, { id: b, expectedUpdatedAt: row.updated_at, action: "publish", company: row.company, title: row.title,
    description: row.description, compensationType: row.compensation_type, compensationText: row.compensation_text, cashAmount: row.cash_amount,
    deliverables: row.deliverables, eligibility: row.eligibility, usageRights: row.usage_rights, applicationUrl: row.application_url, closingAt: future,
    campaignKey: `campaign-${b}`, notes: "", verified: true, removeLogo: true });
  assert.equal(removedLogo, file);
  await withdrawCompanyLogo(db, bucket, file);
  assert.equal((await job(a))?.company_logo, null);
  assert.equal((await job(b))?.company_logo, null);
  assert.equal(await ownsCompanyLogo(db, "u-withdraw", file), false);
  assert.equal(await lastCompanyLogo(db, "u-withdraw", "Withdrawn Co"), null);
  assert.equal((await serveCompanyLogo(bucket, file)).status, 404);
});

test("JobPosting markup names the brand's logo as an absolute URL", async () => {
  const file = await uploadCompanyLogo(db, bucket, "u-seo", PNG);
  const id = await submit("u-seo", { companyLogo: file });
  await publish(id);
  const page = await publicJob(db, id);
  assert.ok(page);
  const data = jobPostingData({ ...page, applicant_countries: JSON.stringify(["US"]) });
  assert.equal((data?.hiringOrganization as { logo?: string }).logo, `https://ugc.community/company-logos/${file}`);
  assert.equal("logo" in (jobPostingData({ ...page, company_logo: null, applicant_countries: JSON.stringify(["US"]) })?.hiringOrganization ?? {}), false);
});
