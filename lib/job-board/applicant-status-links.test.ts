import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { applicationEmailContent } from "./application-email";
import { listApplicants, setApplicantStatus } from "./applicant-inbox";
import { applicantForToken, applicantStatusLinks, applicantStatusToken, labelFromEmail, verifyApplicantStatusToken } from "./applicant-status-links";
import { reportToken } from "./listing-reports";
import type { Application } from "./applications";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const SECRET = "test-secret", NOW = "2026-12-10T12:00:00.000Z";
const profile = { name: "Ana Ruiz", headline: "Skincare UGC", bio: "Ten years of filming short videos.", location: "Austin, TX", niches: "", availability: "", instagram: "", tiktok: "", youtube: "", portfolio: "" };
const row = (id: string) => db.prepare("SELECT brand_status, brand_status_at, brand_status_via, brand_viewed_at FROM board_applications WHERE id=?").bind(id).first<Record<string, string | null>>();

before(async () => {
  await applyJobBoardMigrations(db);
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, application_url, submitter_user_id, created_at, updated_at, published_at)
    VALUES ('job-a', 'published', 'Acme', 'Serum video', 'A brief', 'casting@acme.test', '', 'brand-1', ?, ?, ?)`).bind(NOW, NOW, NOW).run();
  for (const [id, status] of [["app-1", "sent"], ["app-2", "sent"], ["app-3", "failed"]]) await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    VALUES (?, 'job-a', ?, 'casting@acme.test', 'ana@creators.test', 'Serum video', 'Acme', ?, 'I film skincare every week.', ?, ?)`).bind(id, `creator-${id}`, JSON.stringify(profile), status, NOW).run();
});
after(async () => { await mf.dispose(); });

test("a token only works whole, for its own application, with our secret", async () => {
  const token = await applicantStatusToken(SECRET, "app-1");
  assert.equal(await verifyApplicantStatusToken(SECRET, token), "app-1");
  for (const bad of ["", "app-1", token.slice(0, -1), token.replace("app-1", "app-2"), `${token}x`, await reportToken(SECRET, "app-1")]) assert.equal(await verifyApplicantStatusToken(SECRET, bad), null, bad);
  assert.equal(await verifyApplicantStatusToken("other", token), null);
  assert.equal(await verifyApplicantStatusToken("", token), null);
});

test("opening a link saves nothing and never reveals the saved label", async () => {
  await setApplicantStatus(db, "brand-1", "app-1", "not_a_fit", new Date(NOW));
  const before = await row("app-1");
  const seen = await applicantForToken(db, SECRET, await applicantStatusToken(SECRET, "app-1"));
  assert.deepEqual(seen, { jobId: "job-a", jobTitle: "Serum video", company: "Acme", name: "Ana Ruiz" });
  assert.deepEqual(await row("app-1"), before);
  assert.equal(before?.brand_status_via, "inbox");
  assert.equal(await applicantForToken(db, SECRET, await applicantStatusToken(SECRET, "app-3")), null, "never reached the brand");
});

test("a press labels that applicant only, counts as seen, and shows in the inbox", async () => {
  const at = new Date("2026-12-11T09:00:00.000Z");
  assert.deepEqual(await labelFromEmail(db, SECRET, await applicantStatusToken(SECRET, "app-2"), "shortlisted", at), { jobId: "job-a", status: "shortlisted" });
  assert.deepEqual({ ...await row("app-2") }, { brand_status: "shortlisted", brand_status_at: at.toISOString(), brand_status_via: "email", brand_viewed_at: at.toISOString() });
  assert.equal((await row("app-1"))?.brand_status, "not_a_fit");
  assert.equal((await listApplicants(db, "job-a")).counts.shortlisted, 1);
  assert.equal(await db.prepare("SELECT 1 FROM board_listing_reports WHERE job_id='job-a'").first(), null);
  assert.equal(await labelFromEmail(db, SECRET, "app-1.forged", "hired"), null);
  assert.equal(await labelFromEmail(db, SECRET, await applicantStatusToken(SECRET, "app-3"), "hired"), null);
  assert.equal((await row("app-3"))?.brand_status, "new");
});

test("Hired from the email answers the listing report", async () => {
  await labelFromEmail(db, SECRET, await applicantStatusToken(SECRET, "app-2"), "hired", new Date(NOW));
  assert.equal((await db.prepare("SELECT outcome FROM board_listing_reports WHERE job_id='job-a'").first<{ outcome: string }>())?.outcome, "hired");
});

test("the email has the three buttons, and goes out without them when there's no secret", async () => {
  const application = { id: "app-1", job_id: "job-a", job_title: "Serum video", company: "Acme", message: "Hello there" } as Application;
  const links = await applicantStatusLinks(SECRET, "app-1");
  const { html, text } = applicationEmailContent(application, profile, null, undefined, links);
  for (const [status, label] of [["shortlisted", "Shortlist"], ["not_a_fit", "Not a fit"], ["hired", "Hired"]] as const) {
    assert.ok(links![status].startsWith("https://ugc.community/applicant-status?token=app-1."));
    assert.ok(html.includes(`href="${links![status].replace(/&/g, "&amp;")}"`) && html.includes(`>${label}</a>`), label);
    assert.ok(text.includes(`${label}: ${links![status]}`), label);
  }
  assert.equal(await applicantStatusLinks(undefined, "app-1"), null);
  assert.equal(applicationEmailContent(application, profile, null, undefined, null).html.includes("applicant-status"), false);
});
