import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "@/lib/job-board/test-migrations";
import { handleAppApi, SIGNED_OUT_RESULTS, type AppUser } from "./handler";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const NOW = new Date().toISOString(), LATER = new Date(Date.now() + 20 * 86400_000).toISOString();
const SECRET = "private-submitter@acme.test";

const account = (id: string, emailVerified = true): AppUser => ({ id, name: id, email: `${id}@example.test`, image: null, emailVerified });
const brand = account("brand-1"), other = account("brand-2"), ana = account("ana"), ben = account("ben");
async function call(path: string, user: AppUser | null = null, method = "GET"): Promise<{ status: number; body: any; text: string }> {
  const request = new Request(`https://ugc.community/api/app/v1/${path}`, { method });
  const response = await handleAppApi(request, new URL(request.url).pathname.split("/").slice(4).map(decodeURIComponent), { db, user });
  const text = await response.text();
  return { status: response.status, body: JSON.parse(text), text };
}
const profile = (name: string, extra: object = {}) => JSON.stringify({ name, headline: `${name} films skincare`, bio: "Ten years of filming short videos.", location: "Austin", niches: "Beauty", availability: "", instagram: "", tiktok: "https://tiktok.com/@x", youtube: "", portfolio: "", ...extra });

before(async () => {
  await applyJobBoardMigrations(db);
  for (const user of [brand, other, ana, ben]) await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, 0, 0)").bind(user.id, user.name, user.email).run();
  const job = (id: string, owner: string, status = "published") => db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, application_url, submitter_user_id, submitter_email, review_notes, closing_at, created_at, updated_at, published_at)
    VALUES (?, ?, 'Acme', ?, 'A skincare brief', ?, '', ?, ?, 'internal-note', ?, ?, ?, ?)`).bind(id, status, `Serum ${id}`, SECRET, owner, SECRET, LATER, NOW, NOW, NOW).run();
  for (let i = 1; i <= 7; i++) await job(`job-${i}`, "brand-1");
  await job("job-pending", "brand-1", "pending_review");
  const creator = (id: string, slug: string, searchable: number, json: string) => db.prepare("INSERT INTO board_creator_profiles (user_id, share_id, profile_json, updated_at, searchable, public_slug) VALUES (?, ?, ?, ?, ?, ?)").bind(id, `share-${id}`, json, NOW, searchable, slug).run();
  await creator("ana", "ana-1", 1, profile("Ana", { rates: { oneVideo: 777 }, ratesVisibility: "hidden" }));
  await creator("ben", "ben-1", 0, profile("Ben"));
  await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    VALUES ('app-1', 'job-1', 'ana', ?, 'ana@example.test', 'Serum', 'Acme', ?, 'I film skincare every week.', 'sent', ?)`).bind(SECRET, profile("Ana"), NOW).run();
});
after(async () => { await mf.dispose(); });

test("the feed and job pages are public, and never carry a brand's private columns", async () => {
  const feed = await call("feed");
  assert.equal(feed.status, 200);
  assert.equal(feed.body.total, 7, "the listing in review is left out");
  const job = await call("jobs/job-1");
  assert.equal(job.body.job.title, "Serum job-1");
  assert.equal(job.body.job.email_apply_enabled, 1);
  assert.equal(job.body.apply, null, "signed out");
  for (const { text } of [feed, job]) for (const secret of [SECRET, "internal-note", "brand-1"]) assert.ok(!text.includes(secret), secret);
  assert.equal((await call("jobs/job-pending", brand)).status, 404);
});

test("signed-out searches show a few results, like the site", async () => {
  const locked = await call("feed?q=skincare&page=2");
  assert.deepEqual([locked.body.jobs.length, locked.body.total, locked.body.locked, locked.body.nextPage], [SIGNED_OUT_RESULTS, 7, true, null]);
  const open = await call("feed?q=skincare", ana);
  assert.deepEqual([open.body.jobs.length, open.body.locked], [7, false]);
});

test("only creators who listed themselves are found, without their account id or hidden rates", async () => {
  const list = await call("creators");
  assert.deepEqual(list.body.creators.map((creator: { slug: string }) => creator.slug), ["ana-1"]);
  const page = await call("creators/ana-1");
  assert.equal(page.body.profile.name, "Ana");
  for (const { text } of [list, page]) for (const secret of ["777", "share-ana", "ana@example.test", "userId"]) assert.ok(!text.includes(secret), secret);
  assert.equal((await call("creators/ben-1")).status, 404);
});

test("account pages need a signed-in account", async () => {
  for (const path of ["me", "dashboard", "saved", "postings", "postings/job-1", "postings/job-1/applicants"]) assert.equal((await call(path)).status, 401, path);
  assert.equal((await call("postings/job-1/seen", null, "POST")).status, 401);
  assert.equal((await call("nope", ana)).status, 404);
  assert.equal((await call("me/x/y/z", ana)).status, 404);
  assert.equal((await call("me", ana, "POST")).status, 405);
});

test("a brand sees its own listings and applicants; nobody else does", async () => {
  assert.equal((await call("postings", brand)).body.totalJobs, 8);
  assert.equal((await call("postings", other)).body.totalJobs, 0);
  assert.equal((await call("postings/job-1", other)).status, 404);
  const inbox = await call("postings/job-1/applicants", brand);
  assert.deepEqual([inbox.body.counts.all, inbox.body.applicants[0].name], [1, "Ana"]);
  for (const user of [other, ana]) {
    assert.equal((await call("postings/job-1/applicants", user)).status, 404);
    assert.equal((await call("postings/job-1/seen", user, "POST")).status, 404);
  }
});

test("applications are marked seen only when the app says so", async () => {
  const seen = () => db.prepare("SELECT seen_at FROM board_applications WHERE id='app-1'").first<{ seen_at: string | null }>().then(row => row?.seen_at);
  await call("postings/job-1/applicants", brand);
  assert.equal(await seen(), null, "loading the list doesn't tell the creator");
  assert.equal((await call("postings/job-1/seen", brand, "POST")).status, 200);
  assert.ok(await seen());
});

test("a job page knows what this account can do with it", async () => {
  assert.equal((await call("jobs/job-1", ana)).body.apply.state.kind, "sent");
  assert.equal((await call("jobs/job-2", ana)).body.apply.state.kind, "form");
  assert.equal((await call("jobs/job-2", other)).body.apply.state.kind, "no-profile");
  assert.equal((await call("jobs/job-2", account("ana", false))).body.apply.state.kind, "unverified");
});

test("me returns the account, its dashboard and its own profile", async () => {
  const { body } = await call("me", ana);
  assert.deepEqual([body.user.id, body.role, body.profile.publicSlug, body.profile.profile.rates.oneVideo], ["ana", "creator", "ana-1", 777]);
});

test("the job form opens with the account's own draft or listing, never someone else's", async () => {
  assert.equal((await call("post-job")).status, 401);
  assert.deepEqual([(await call("post-job", brand)).body.mode, (await call("post-job", brand)).body.fields], ["new", []]);
  await db.prepare("INSERT INTO board_post_drafts (user_id, fields, created_at, updated_at) VALUES ('brand-1', ?, ?, ?)").bind(JSON.stringify([["title", "My draft"]]), NOW, NOW).run();
  assert.deepEqual((await call("post-job", brand)).body.fields, [["title", "My draft"]]);
  assert.deepEqual((await call("post-job", other)).body.fields, []);
  const title = (body: { fields: [string, string][] }) => body.fields.find(([name]) => name === "title")?.[1];
  const edit = (await call("post-job?edit=job-pending", brand)).body;
  assert.deepEqual([edit.mode, edit.jobId, edit.pending, title(edit)], ["edit", "job-pending", true, "Serum job-pending"]);
  const relist = (await call("post-job?from=job-2", brand)).body;
  assert.deepEqual([relist.mode, relist.jobId, title(relist)], ["relist", null, "Serum job-2"]);
  for (const query of ["edit=job-pending", "from=job-2"]) assert.equal((await call(`post-job?${query}`, other)).status, 404);
});
