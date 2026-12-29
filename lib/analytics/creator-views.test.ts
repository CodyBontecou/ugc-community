import { before, after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { analyticsPath, batchSchema, type EventBatch } from "./model";
import { creatorProfilePage } from "./browser";
import { creatorViewReport, topCreatorProfiles } from "./creator-views";
import { creatorAnalytics, CREATOR_VIEWS_SINCE } from "./creator-report";
import { analyticsReport, reportCsv } from "./report";
import { writeEvents } from "./store";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = new Date("2026-10-25T16:00:00Z"), recent = new Date(now.getTime() - 1000);
before(async () => {
  await applyJobBoardMigrations(db);
  await db.prepare("INSERT INTO users(id,name,email,email_verified,created_at,updated_at) VALUES('u-ada','Ada','ada@example.com',1,0,0)").run();
  await db.prepare(`INSERT INTO board_creator_profiles(user_id,share_id,profile_json,updated_at,searchable,public_slug) VALUES('u-ada','share-ada',?,?,1,'ada-films')`)
    .bind(JSON.stringify({ name: "Ada Lovelace" }), recent.toISOString()).run();
});
after(async () => { await mf.dispose(); });
beforeEach(async () => { await db.prepare("DELETE FROM analytics_events").run(); });
type Page = "profile" | "kit" | "availability";
function view(creator: string, creatorPage: Page = "profile", source: EventBatch["source"] = "google") {
  return { id: crypto.randomUUID(), occurredAt: recent.toISOString(), name: "creator_profile_view" as const, path: `/ugc-creators/${creator}${creatorPage === "profile" ? "" : `/${creatorPage}`}`, properties: { creator, creatorPage } };
}
async function visit(events: ReturnType<typeof view>[], at = recent, source: EventBatch["source"] = "google") {
  await writeEvents(db, { consent: "default", sessionId: crypto.randomUUID(), source, device: "mobile", events }, at);
}

test("creator pages map to route templates and keep only the public slug", () => {
  assert.equal(analyticsPath("/ugc-creators"), "/ugc-creators");
  assert.equal(analyticsPath("/ugc-creators/ada-films?utm_source=x"), "/ugc-creators/:slug");
  assert.equal(analyticsPath("/ugc-creators/ada-films/kit"), "/ugc-creators/:slug/kit");
  assert.equal(analyticsPath("/ugc-creators/ada-films/availability/"), "/ugc-creators/:slug/availability");
  for (const path of ["/ugc-creators/sitemap.xml", "/ugc-creators/Ada", "/ugc-creators/ada/other"]) assert.equal(analyticsPath(path), null);
  assert.deepEqual(creatorProfilePage("/ugc-creators/ada-films/kit"), { slug: "ada-films", page: "kit" });
  assert.equal(creatorProfilePage("/creator-profile/private-share"), null);
});
test("creator_profile_view needs a slug-shaped creator and a page", () => {
  const event = view("ada-films");
  const parse = (properties: object) => batchSchema.safeParse({ consent: "default", sessionId: crypto.randomUUID(), source: "direct", device: "desktop", events: [{ ...event, properties }] }).success;
  assert.equal(parse(event.properties), true);
  assert.equal(parse({ creator: "ada-films" }), false);
  assert.equal(parse({ creatorPage: "profile" }), false);
  assert.equal(parse({ creator: "u-ada'--", creatorPage: "profile" }), false);
  assert.equal(parse({ creator: "ada-films", creatorPage: "dashboard" }), false);
});
test("a creator's report counts only their views, by page, day and source, against the previous period", async () => {
  await visit([view("ada-films"), view("ada-films", "kit")]);
  await visit([view("ada-films")], recent, "chatgpt");
  await visit([view("someone-else"), view("someone-else")]);
  await visit([view("ada-films")], new Date(now.getTime() - 10 * 86400_000));
  const report = await creatorViewReport(db, "ada-films", 7, now);
  assert.equal(report.views, 3); assert.equal(report.visitors, 2);
  assert.deepEqual(report.previous, { views: 1, visitors: 1 });
  assert.deepEqual(report.pages, { profile: 2, kit: 1, availability: 0 });
  assert.equal(report.daily.length, 8); assert.equal(report.daily.at(-1)?.views, 3);
  assert.deepEqual(report.sources, [{ label: "chatgpt", sessions: 1 }, { label: "google", sessions: 1 }]);
  assert.equal((await creatorViewReport(db, "nobody", 30, now)).views, 0);
});
test("the admin report lists the most viewed creators with their names", async () => {
  await visit([view("ada-films"), view("ada-films", "kit"), view("ada-films")]);
  await visit([view("gone-creator")]);
  const top = await topCreatorProfiles(db, new Date(now.getTime() - 86400_000).toISOString(), now.toISOString());
  assert.deepEqual(top, [{ slug: "ada-films", name: "Ada Lovelace", views: 3, visitors: 1, kitViews: 1 }, { slug: "gone-creator", name: null, views: 1, visitors: 1, kitViews: 0 }]);
  const report = await analyticsReport(db, 7, now);
  assert.equal(report.creators[0].slug, "ada-films");
  assert.match(reportCsv(report), /"creator profile views","ada-films: Ada Lovelace","3","1"/);
});
test("a creator's analytics count their own sent applications and invites, and compare only fully counted periods", async () => {
  const at = (days: number) => new Date(now.getTime() - days * 86400_000).toISOString();
  await db.prepare("INSERT INTO board_jobs (id, status, company, title, description, application_url, created_at, updated_at) VALUES ('j1','published','Acme','Serum','A brief','https://acme.test',?1,?1),('j2','published','Acme','Serum','A brief','https://acme.test',?1,?1),('j3','published','Acme','Serum','A brief','https://acme.test',?1,?1)").bind(at(20)).run();
  const apply = (id: string, job: string, user: string, status: string, created: string, seen: string | null) => db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at, seen_at)
    VALUES (?,?,?,'casting@acme.test','ada@example.com','Serum','Acme','{}','I film skincare every week.',?,?,?)`).bind(id, job, user, status, created, seen).run();
  await apply("a1", "j1", "u-ada", "sent", at(1), at(0.5)); await apply("a2", "j2", "u-ada", "sent", at(10), at(9));
  await apply("a3", "j3", "u-ada", "failed", at(1), null); await apply("a4", "j1", "u-bob", "sent", at(1), at(0.5));
  const invite = (id: string, job: string, user: string, sent: string | null) => db.prepare("INSERT INTO board_invites (id, job_id, creator_user_id, brand_user_id, created_at, send_after, sent_at) VALUES (?,?,?,'brand',?,?,?)").bind(id, job, user, at(2), at(2), sent).run();
  await invite("i1", "j1", "u-ada", at(2)); await invite("i2", "j2", "u-ada", null); await invite("i3", "j1", "u-bob", at(2));
  await visit([view("ada-films")]);
  const report = await creatorAnalytics(db, "u-ada", "ada-films", 7, now);
  assert.equal(report.views.views, 1);
  assert.deepEqual(report.applications, { current: 1, previous: 1, seen: 1 });
  assert.deepEqual(report.invites, { current: 1, previous: 0 }, "a queued invite hasn't reached them");
  assert.equal(report.comparable, false, "before counting started");
  await assert.rejects(creatorAnalytics(db, "", "ada-films", 7, now));
  const on = (day: string, days: number) => creatorAnalytics(db, "u-ada", "ada-films", days, new Date(`${day}T16:00:00Z`));
  assert.equal((await on("2026-12-29", 7)).comparable, true);
  assert.equal((await on("2026-12-29", 30)).comparable, false, "the 30 days before weren't counted");
  assert.equal((await on("2026-12-29", 30)).countedSince, CREATOR_VIEWS_SINCE);
  assert.equal((await on("2027-03-01", 30)).comparable, true); assert.equal((await on("2027-03-01", 30)).countedSince, null);
  assert.equal((await on("2027-09-01", 90)).comparable, false, "events are kept for 90 days, so a 90-day period has nothing to compare with");
});
