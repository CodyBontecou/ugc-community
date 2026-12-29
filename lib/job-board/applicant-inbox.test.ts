import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { listCreatorApplications } from "./application-history";
import { ApplicantInboxError, inboxEngagement, inboxJob, isPoster, listApplicants, markApplicantsViewed, setApplicantStatus } from "./applicant-inbox";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const NOW = "2026-12-10T12:00:00.000Z";
const profile = (name: string, extra: object = {}) => JSON.stringify({ name, headline: `${name} films skincare`, bio: "Ten years of filming short videos.", location: "Austin, TX", niches: "", availability: "", instagram: "", tiktok: "https://tiktok.com/@x", youtube: "", portfolio: "", ...extra });

async function job(id: string, owner: string) {
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, application_url, submitter_user_id, created_at, updated_at, published_at)
    VALUES (?, 'published', 'Acme', 'Serum video', 'A brief', 'casting@acme.test', '', ?, ?, ?, ?)`).bind(id, owner, NOW, NOW, NOW).run();
}
async function application(id: string, jobId: string, userId: string, status: string, createdAt: string, json = profile("Ana Ruiz")) {
  await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    VALUES (?, ?, ?, 'casting@acme.test', ?, 'Serum video', 'Acme', ?, 'I film skincare every week and love this brief.', ?, ?)`)
    .bind(id, jobId, userId, `${userId}@creators.test`, json, status, createdAt).run();
}

before(async () => {
  await applyJobBoardMigrations(db);
  await job("job-a", "brand-1");
  await job("job-b", "brand-2");
  await application("app-1", "job-a", "creator-1", "sent", "2026-12-10T13:00:00.000Z", profile("Ana Ruiz", { rates: { oneVideo: 150, rawFootage: 50 }, ratesVisibility: "applications" }));
  await application("app-2", "job-a", "creator-2", "sent", "2026-12-10T14:00:00.000Z", profile("Ben Ode", { rates: { oneVideo: 200 }, ratesVisibility: "hidden" }));
  await application("app-3", "job-a", "creator-3", "failed", "2026-12-10T15:00:00.000Z");
  await application("app-4", "job-b", "creator-1", "sent", "2026-12-10T13:30:00.000Z");
});
after(async () => { await mf.dispose(); });

test("only the listing's poster, or an admin, can open its inbox", async () => {
  assert.equal((await inboxJob(db, "job-a", { id: "brand-1", admin: false }))?.id, "job-a");
  assert.equal(await inboxJob(db, "job-a", { id: "brand-2", admin: false }), null, "another brand");
  assert.equal(await inboxJob(db, "job-a", { id: "creator-1", admin: false }), null, "an applicant");
  assert.equal(await inboxJob(db, "missing", { id: "brand-1", admin: true }), null);
  assert.equal(await inboxJob(db, "job-a' OR 1=1 --", { id: "brand-1", admin: false }), null);
  const asAdmin = await inboxJob(db, "job-a", { id: "admin-1", admin: true });
  assert.equal(asAdmin?.id, "job-a");
  assert.equal(isPoster(asAdmin!, { id: "admin-1", admin: true }), false, "admins read but aren't the brand");
});

test("lists sent applications from the snapshot, newest first, with rates only when shared with applications", async () => {
  const { applicants, counts } = await listApplicants(db, "job-a");
  assert.deepEqual(applicants.map(a => a.id), ["app-2", "app-1"], "failed sends never reached the brand");
  assert.deepEqual(counts, { all: 2, new: 2, shortlisted: 0, not_a_fit: 0, hired: 0 });
  const ana = applicants.find(a => a.id === "app-1")!;
  assert.equal(ana.name, "Ana Ruiz");
  assert.deepEqual(ana.rates, [{ label: "One video", value: "$150" }, { label: "Raw footage", value: "+$50" }]);
  assert.deepEqual(ana.links, [{ label: "TikTok", url: "https://tiktok.com/@x", handle: "@x" }]);
  assert.match(ana.replyHref, /^mailto:creator-1@creators\.test\?subject=Re%3A%20UGC%20application/);
  assert.deepEqual(applicants.find(a => a.id === "app-2")!.rates, [], "hidden rates stay hidden");
});

test("marks applications viewed once", async () => {
  assert.equal(await markApplicantsViewed(db, "job-a", new Date("2026-12-11T09:00:00.000Z")), 2);
  assert.equal(await markApplicantsViewed(db, "job-a", new Date("2026-12-12T09:00:00.000Z")), 0, "a later visit isn't a first view");
  const row = await db.prepare("SELECT brand_viewed_at FROM board_applications WHERE id='app-1'").first<{ brand_viewed_at: string }>();
  assert.equal(row?.brand_viewed_at, "2026-12-11T09:00:00.000Z");
});

test("the poster sets a status; others can't, and unknown statuses are refused", async () => {
  await assert.rejects(setApplicantStatus(db, "brand-2", "app-1", "shortlisted"), (error: unknown) => error instanceof ApplicantInboxError && error.status === 404);
  await assert.rejects(setApplicantStatus(db, "brand-1", "app-1", "maybe"), (error: unknown) => error instanceof ApplicantInboxError && error.status === 400);
  await assert.rejects(setApplicantStatus(db, "brand-1", "app-3", "shortlisted"), ApplicantInboxError, "an unsent application isn't in the inbox");
  assert.deepEqual(await setApplicantStatus(db, "brand-1", "app-1", "shortlisted", new Date(NOW)), { jobId: "job-a", status: "shortlisted" });
  const { counts } = await listApplicants(db, "job-a");
  assert.deepEqual(counts, { all: 2, new: 1, shortlisted: 1, not_a_fit: 0, hired: 0 });
  assert.equal(await db.prepare("SELECT outcome FROM board_listing_reports WHERE job_id='job-a'").first(), null, "only Hired answers the listing report");
});

test("Hired answers the listing report's did-you-hire question", async () => {
  await db.prepare("INSERT INTO board_listing_reports (job_id, outcome, outcome_at) VALUES ('job-b', 'not_yet', ?)").bind(NOW).run();
  await setApplicantStatus(db, "brand-2", "app-4", "hired", new Date("2026-12-12T00:00:00.000Z"));
  const report = await db.prepare("SELECT outcome, outcome_at FROM board_listing_reports WHERE job_id='job-b'").first<{ outcome: string; outcome_at: string }>();
  assert.deepEqual({ ...report }, { outcome: "hired", outcome_at: "2026-12-12T00:00:00.000Z" });
  await setApplicantStatus(db, "brand-2", "app-4", "hired", new Date("2026-12-13T00:00:00.000Z"));
  assert.equal((await db.prepare("SELECT outcome_at FROM board_listing_reports WHERE job_id='job-b'").first<{ outcome_at: string }>())?.outcome_at, "2026-12-12T00:00:00.000Z", "keeps the first answer's time");
  await setApplicantStatus(db, "brand-1", "app-2", "hired", new Date(NOW));
  assert.equal((await db.prepare("SELECT outcome FROM board_listing_reports WHERE job_id='job-a'").first<{ outcome: string }>())?.outcome, "hired", "creates the answer when there was none");
});

test("engagement: listings whose poster opened the inbox within 3 days, and how many applications got a status", async () => {
  // job-a: first application 12-10 13:00, viewed 12-11 → within 3 days; job-b: never viewed in the inbox but labelled (labelling counts as a view).
  const result = await inboxEngagement(db, "2026-12-01T00:00:00.000Z", "2026-12-31T00:00:00.000Z");
  assert.deepEqual(result, { listings: 2, openedIn3Days: 2, applications: 3, labelled: 3 });
  assert.deepEqual(await inboxEngagement(db, "2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"), { listings: 0, openedIn3Days: 0, applications: 0, labelled: 0 });
});

test("creators are shown only opens from after brands were told about it", async () => {
  await job("job-seen", "brand-3");
  await application("app-seen", "job-seen", "creator-9", "sent", "2026-12-20T10:00:00.000Z");
  await application("app-seen-failed", "job-seen", "creator-8", "failed", "2026-12-20T10:00:00.000Z");
  await application("app-seen-labelled", "job-seen", "creator-7", "sent", "2026-12-20T11:00:00.000Z");
  // Opened before the notice existed: measured, never shown.
  await db.prepare("UPDATE board_applications SET brand_viewed_at='2026-12-21T10:00:00.000Z' WHERE id='app-seen'").run();
  const seen = async (userId: string) => (await listCreatorApplications(db, userId))[0].seen_at;
  assert.equal(await seen("creator-9"), null);
  await setApplicantStatus(db, "brand-3", "app-seen-labelled", "not_a_fit", new Date("2027-01-02T10:00:00.000Z"));
  const labelled = (await listCreatorApplications(db, "creator-7"))[0];
  assert.equal(labelled.seen_at, "2027-01-02T10:00:00.000Z", "labelling counts as opening it");
  assert.equal("brand_status" in labelled, false, "the label itself never reaches the creator");
  assert.equal(await markApplicantsViewed(db, "job-seen", new Date("2027-01-03T10:00:00.000Z")), 0, "not a first view for the inbox measure");
  assert.equal(await seen("creator-9"), "2027-01-03T10:00:00.000Z");
  assert.equal(await seen("creator-8"), null, "a failed send never reached the brand");
  await markApplicantsViewed(db, "job-seen", new Date("2027-01-05T10:00:00.000Z"));
  assert.equal(await seen("creator-9"), "2027-01-03T10:00:00.000Z", "keeps the first time");
});
