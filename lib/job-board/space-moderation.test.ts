import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { AUTO_HIDE_REPORTS, anonymousReporterKey, moderateSpace, moderationQueue, openSpaceReportCount, reportSpace, reportedCreator } from "./space-moderation";
import { deleteCreatorSpace, getCreatorSpace, saveCreatorSpace, visibleCreatorSpace } from "./spaces";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const bucket = await mf.getR2Bucket("CREATOR_MEDIA") as unknown as R2Bucket;
const noFetch = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
const profile = (name: string) => JSON.stringify({ name, headline: "UGC creator", bio: "A test creator for moderation.", location: "", niches: "", availability: "", instagram: "https://instagram.com/x", tiktok: "", youtube: "", portfolio: "" });

async function creator(id: string, options: { searchable?: boolean } = {}) {
  await db.batch([
    db.prepare("INSERT INTO users (id, name, email, created_at, updated_at) VALUES (?, ?, ?, 0, 0)").bind(id, id, `${id}@example.test`),
    db.prepare("INSERT INTO board_creator_profiles (user_id, share_id, profile_json, updated_at, searchable, public_slug) VALUES (?, ?, ?, '2026-12-05', ?, ?)")
      .bind(id, `share-${id}`, profile(id), options.searchable ? 1 : 0, options.searchable ? `slug-${id}` : null),
  ]);
  await saveCreatorSpace(db, bucket, id, { html: `<p>${id}'s space</p>`, css: "" }, { fetcher: noFetch });
}
const report = (userId: string, reporterKey: string, reporterUserId: string | null = null) =>
  reportSpace(db, { userId, reporterKey, reporterUserId, reason: "scam", details: "Asks brands to pay by gift card", page: `share:share-${userId}` });

before(async () => {
  await applyJobBoardMigrations(db);
  await creator("alice", { searchable: true });
  await creator("bob");
  await creator("carol");
  await creator("dave");
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, created_at, updated_at, published_at) VALUES ('job', 'published', 'Brand', 'Role', 'Brief', 'apply@example.com', ?, ?, ?)`).bind(now, now, now),
    db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at) VALUES ('app-sent', 'job', 'alice', 'apply@example.com', 'alice@example.test', 'Role', 'Brand', '{}', 'Hi', 'sent', ?)`).bind(now),
  ]);
});
after(async () => { await mf.dispose(); });

test("reports find the creator from the page's public identifier only", async () => {
  assert.equal(await reportedCreator(db, { source: "share", id: "share-bob" }), "bob");
  assert.equal(await reportedCreator(db, { source: "public", id: "slug-alice" }), "alice");
  assert.equal(await reportedCreator(db, { source: "public", id: "slug-bob" }), null, "bob isn't in the directory");
  assert.equal(await reportedCreator(db, { source: "application", id: "app-sent" }), "alice");
  assert.equal(await reportedCreator(db, { source: "share", id: "nope" }), null);
  const a = await anonymousReporterKey("203.0.113.9", "salt"), b = await anonymousReporterKey("203.0.113.9", "salt");
  assert.equal(a, b);
  assert.notEqual(a, await anonymousReporterKey("203.0.113.10", "salt"));
  assert.doesNotMatch(a, /203/);
});

test("each reporter counts once, creators can't report themselves, and enough reports hide the space", async () => {
  await assert.rejects(report("bob", "user:bob", "bob"), /your own space/);
  const first = await report("bob", "user:mallory", "mallory");
  assert.deepEqual(first, { counted: true, openReports: 1, autoHidden: false, firstReport: true });
  const repeat = await report("bob", "user:mallory", "mallory");
  assert.equal(repeat.counted, false);
  assert.equal(repeat.openReports, 1);
  for (let i = 2; i < AUTO_HIDE_REPORTS; i++) assert.equal((await report("bob", `ip:${i}`)).autoHidden, false);
  assert.ok(await visibleCreatorSpace(db, "bob"));
  const last = await report("bob", "ip:last");
  assert.equal(last.autoHidden, true);
  assert.equal(await visibleCreatorSpace(db, "bob"), null);
  assert.equal((await getCreatorSpace(db, "bob"))?.moderation, "hidden");
  await assert.rejects(report("bob", "ip:later"), /isn’t shown/);

  const queue = await moderationQueue(db);
  const item = queue.find(entry => entry.userId === "bob")!;
  assert.equal(item.reports.length, AUTO_HIDE_REPORTS);
  assert.equal(item.reports[0].signedIn, true);
  assert.equal(item.reports[1].signedIn, false);
  assert.ok(await openSpaceReportCount(db) >= 1);

  // The admin decides the space is fine: it's shown again and the reports are closed.
  await moderateSpace(db, "bob", { action: "keep" });
  assert.ok(await visibleCreatorSpace(db, "bob"));
  assert.equal((await moderationQueue(db)).some(entry => entry.userId === "bob"), false);
  // Closed reports don't block the same people from reporting again later.
  assert.equal((await report("bob", "user:mallory", "mallory")).counted, true);
  await moderateSpace(db, "bob", { action: "keep" });
});

test("a hidden space shows its note to the creator and stays hidden through edits until restored", async () => {
  await report("carol", "ip:x");
  await assert.rejects(moderateSpace(db, "carol", { action: "hide", note: "" }), /Tell the creator why/);
  await moderateSpace(db, "carol", { action: "hide", note: "Remove the payment request to have it reviewed again." });
  let space = (await getCreatorSpace(db, "carol"))!;
  assert.equal(space.moderation, "hidden");
  assert.equal(space.moderationNote, "Remove the payment request to have it reviewed again.");
  assert.equal(space.reviewRequested, false);
  assert.equal((await moderationQueue(db)).some(entry => entry.userId === "carol"), false, "decided, nothing open");

  await saveCreatorSpace(db, bucket, "carol", { html: "<p>Fixed</p>", css: "" }, { fetcher: noFetch });
  space = (await getCreatorSpace(db, "carol"))!;
  assert.equal(space.moderation, "hidden");
  assert.equal(space.reviewRequested, true);
  assert.equal(await visibleCreatorSpace(db, "carol"), null);
  assert.equal((await moderationQueue(db)).find(entry => entry.userId === "carol")?.reviewRequestedAt !== null, true);

  await moderateSpace(db, "carol", { action: "restore" });
  assert.deepEqual(await visibleCreatorSpace(db, "carol"), { html: "<p>Fixed</p>", css: "", videos: {} });
  assert.equal((await getCreatorSpace(db, "carol"))?.reviewRequested, false);
  await assert.rejects(moderateSpace(db, "nobody", { action: "keep" }), /not found/);
});

test("deleting a hidden space and starting over doesn't get around moderation", async () => {
  await moderateSpace(db, "dave", { action: "hide", note: "Impersonates a brand." });
  await deleteCreatorSpace(db, bucket, "dave");
  const tombstone = (await getCreatorSpace(db, "dave"))!;
  assert.equal(tombstone.html, "");
  assert.equal(tombstone.moderation, "hidden");
  await saveCreatorSpace(db, bucket, "dave", { html: "<p>Brand new</p>", css: "" }, { fetcher: noFetch });
  assert.equal(await visibleCreatorSpace(db, "dave"), null);
  assert.equal((await getCreatorSpace(db, "dave"))?.reviewRequested, true);
  // A space that was never hidden is deleted outright.
  await deleteCreatorSpace(db, bucket, "alice");
  assert.equal(await getCreatorSpace(db, "alice"), null);
});
