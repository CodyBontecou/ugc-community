import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations, jobBoardMigrations } from "./test-migrations";
import { publicJob, sitemapJobs } from "./job-page";
import { companyPage, sitemapCompanies } from "./companies";
import { reviewJob, type ReviewInput } from "./store";

async function withDb(run: (db: D1Database) => Promise<void>) {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try { await run((await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD); } finally { await mf.dispose(); }
}
const at = "2026-12-01T12:00:00.000Z";
const insert = (db: D1Database, id: string, fields: { status?: string; closing?: string; terms?: string | null; countries?: string | null } = {}) =>
  db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility,
    usage_rights, application_url, closing_at, created_at, updated_at, published_at, submission_terms ${fields.countries !== undefined ? ", applicant_countries" : ""})
    VALUES (?, ?, 'Brand', 'Role', 'Brief', 'cash', 'USD 100 per week', 100, '2 videos', 'US only', 'Organic', 'https://brand.example/apply', ?, ?, ?, ?, ? ${fields.countries !== undefined ? ", ?" : ""})`)
    .bind(id, fields.status ?? "published", fields.closing ?? "2099-01-01T00:00:00.000Z", at, at, at, fields.terms ?? null, ...(fields.countries !== undefined ? [fields.countries] : [])).run();

test("0010 copies applicant countries from structured submissions, but not from worldwide ones", () => withDb(async db => {
  const names = await jobBoardMigrations();
  const last = names.indexOf("0010_applicant_countries.sql");
  await applyJobBoardMigrations(db, names.slice(0, last));
  await insert(db, "countries", { terms: JSON.stringify({ pay: { unit: "per_week", currency: "USD" }, eligibility: { worldwide: false, countries: ["US", "CA"] } }) });
  await insert(db, "worldwide", { terms: JSON.stringify({ eligibility: { worldwide: true, countries: [] } }) });
  await insert(db, "legacy");
  await applyJobBoardMigrations(db, names.slice(last));
  const rows = (await db.prepare("SELECT id, applicant_countries FROM board_jobs ORDER BY id").all<{ id: string; applicant_countries: string | null }>()).results;
  assert.deepEqual(rows, [{ id: "countries", applicant_countries: '["US","CA"]' }, { id: "legacy", applicant_countries: null }, { id: "worldwide", applicant_countries: null }]);
}));

test("the job page shows open and expired published jobs (expired marked closed); the sitemap lists open ones only", () => withDb(async db => {
  await applyJobBoardMigrations(db);
  await insert(db, "open", { countries: '["US"]', terms: JSON.stringify({ pay: { unit: "per_week", currency: "EUR" } }) });
  await insert(db, "expired", { closing: "2026-12-02T00:00:00.000Z" });
  await insert(db, "closed", { status: "closed" });
  await insert(db, "pending", { status: "pending_review" });
  const now = "2026-12-05T00:00:00.000Z";
  const job = await publicJob(db, "open", now);
  assert.equal(job?.applicant_countries, '["US"]');
  assert.equal(job?.pay_unit, "per_week"); assert.equal(job?.pay_currency, "EUR");
  assert.equal("submitter_email" in job!, false);
  assert.equal(job?.closed, false);
  assert.equal((await publicJob(db, "expired", now))?.closed, true, "an expired listing keeps its page, marked closed");
  // status 'closed' only comes from listings that were never published (clarifications.ts): those still 404.
  for (const id of ["closed", "pending", "missing", "bad id!"]) assert.equal(await publicJob(db, id, now), null, id);
  assert.deepEqual((await sitemapJobs(db, now)).map(row => row.id), ["open"]);
}));

test("review saves applicant countries, keeps them when omitted, and clears them when empty", () => withDb(async db => {
  await applyJobBoardMigrations(db);
  await insert(db, "job", { status: "pending_review", countries: null });
  const review = async (applicantCountries?: string[]) => {
    const { updated_at } = (await db.prepare("SELECT updated_at FROM board_jobs WHERE id='job'").first<{ updated_at: string }>())!;
    const input: ReviewInput = { id: "job", expectedUpdatedAt: updated_at, action: "publish", company: "Brand", title: "Role", description: "Brief",
      compensationType: "cash", compensationText: "USD 100 per week", cashAmount: 100, deliverables: "2 videos", eligibility: "US only", usageRights: "Organic",
      applicationUrl: "https://brand.example/apply", closingAt: "2099-01-01T00:00:00.000Z", campaignKey: "brand-role", notes: "", verified: true,
      ...(applicantCountries && { applicantCountries }) };
    await reviewJob(db, input);
    return (await db.prepare("SELECT applicant_countries FROM board_jobs WHERE id='job'").first<{ applicant_countries: string | null }>())!.applicant_countries;
  };
  assert.equal(await review(["US", "GB", "US"]), '["US","GB"]');
  assert.equal(await review(), '["US","GB"]');
  assert.equal(await review([]), null);
}));

test("every job and company in the sitemaps resolves on its page, so none 404s", () => withDb(async db => {
  await applyJobBoardMigrations(db);
  await insert(db, "open");
  await insert(db, "expired", { closing: "2026-12-02T00:00:00.000Z" });
  await insert(db, "closed", { status: "closed" });
  await insert(db, "odd id!");
  await db.prepare("UPDATE board_jobs SET company_slug=CASE id WHEN 'open' THEN 'brand' WHEN 'odd id!' THEN 'Bad Slug' ELSE 'brand' END").run();
  const now = "2026-12-05T00:00:00.000Z";
  const jobs = await sitemapJobs(db, now);
  assert.deepEqual(jobs.map(row => row.id), ["open"]);
  for (const { id } of jobs) assert.ok(await publicJob(db, id, now), id);
  const companies = await sitemapCompanies(db, now);
  assert.deepEqual(companies.map(row => row.slug), ["brand"]);
  for (const { slug } of companies) assert.ok(await companyPage(db, slug, now), slug);
}));
