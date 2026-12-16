import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { featuredJobs, homeShowcase, jobStats, topOptions, type ShowcaseJob } from "./showcase";
import { clickDay } from "./apply-clicks";
import { FEATURED_SPOTS, spotsLeft } from "./featured-terms";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const now = new Date("2026-12-07T12:00:00.000Z");
const iso = (days: number) => new Date(now.getTime() + days * 86400_000).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let n = 0;
/** A published listing, `age` days old, paying `pay` USD per video. */
async function listing({ pay = null as number | null, age = 1, featuredDays = 0, paidAt = iso(-1), videos = null as number | null, type = "cash" } = {}) {
  n++;
  const id = await submitDirectJob(db, {
    contactEmail: "brand@example.com", company: `Brand ${n}`, title: `Role ${n}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: iso(30),
  }, { id: `brand-${n}`, email: "brand@example.com" });
  await db.prepare(`UPDATE board_jobs SET status='published', published_at=?, pay_per_video_usd=?, featured_until=?, featured_paid_at=?, submission_terms=?, compensation_type=? WHERE id=?`)
    .bind(iso(-age), pay, featuredDays ? iso(featuredDays) : null, featuredDays ? paidAt : null, videos ? JSON.stringify({ deliverables: { videos, per: "month" } }) : null, type, id).run();
  return id;
}

test("featured listings: live features only, newest payment first", async () => {
  const older = await listing({ featuredDays: 5, paidAt: iso(-3) });
  const newer = await listing({ featuredDays: 5, paidAt: iso(-1) });
  await listing({ featuredDays: -1 }); // ended
  await listing();
  const ids = (await featuredJobs(db, 20, now.toISOString())).map(job => job.id);
  assert.deepEqual(ids, [newer, older]);
});

test("homepage feed rows carry their video counts", async () => {
  const top = await listing({ pay: 90, age: 2, videos: 30 });
  await listing({ pay: 10, age: 0.5 });
  const show = await homeShowcase(db, now.toISOString());
  const row = show.feed.find(job => job.id === top)!;
  assert.equal(row.videos, 30);
  assert.equal(row.video_period, "month");
  assert.ok(show.total >= 6);
});

test("job table: live Featured listings pinned first, then guaranteed pay newest first, then the rest newest first", async () => {
  const oldFeatured = await listing({ age: 20, featuredDays: 5 });
  const rich = await listing({ pay: 500, age: 10 });
  const fresh = await listing({ age: 0.1 });
  const commission = await listing({ age: 0.05, type: "affiliate" });
  const featuredCommission = await listing({ age: 15, featuredDays: 5, type: "affiliate" });
  const base = await listing({ age: 12, type: "mixed" });
  await listing({ age: 0.2, featuredDays: -1 }); // feature ended: back in the normal order
  const { feed } = await homeShowcase(db, now.toISOString());
  const featured = feed.filter(job => job.featured_until && job.featured_until > now.toISOString());
  assert.ok(featured.some(job => job.id === oldFeatured));
  assert.ok(featured.some(job => job.id === featuredCommission), "Featured pins whatever the pay type");
  assert.deepEqual(feed.slice(0, featured.length).map(job => job.id), featured.map(job => job.id));
  const rest = feed.slice(featured.length);
  const guaranteed = (job: (typeof rest)[number]) => job.compensation_type === "cash" || job.compensation_type === "mixed";
  const split = rest.findIndex(job => !guaranteed(job));
  assert.ok(split > 0 && rest.slice(split).every(job => !guaranteed(job)), "guaranteed pay comes before the rest");
  const at = (job: (typeof rest)[number]) => Date.parse(job.bumped_at || job.published_at!);
  const newestFirst = (list: typeof rest) => list.every((job, i) => i === 0 || at(list[i - 1]) >= at(job));
  assert.ok(newestFirst(rest.slice(0, split)) && newestFirst(rest.slice(split)), "each group is newest first");
  assert.ok(rest.findIndex(job => job.id === base) < rest.findIndex(job => job.id === commission), "base + bonus counts as guaranteed");
  assert.ok(rest.findIndex(job => job.id === fresh) < rest.findIndex(job => job.id === rich), "the amount does not move a job up");
});

test("homepage feed sorts: newest, highest pay and closing soon pin nothing, like /jobs", async () => {
  const featured = await listing({ age: 30, featuredDays: 5 });
  const options = (sort: string) => topOptions({ sort });
  const at = (job: ShowcaseJob) => Date.parse(job.bumped_at || job.published_at!);
  const newest = (await homeShowcase(db, now.toISOString(), options("new"))).feed;
  assert.ok(newest.every((job, i) => i === 0 || at(newest[i - 1]) >= at(job)), "newest first");
  assert.ok(newest.findIndex(job => job.id === featured) > 0, "a Featured listing is not pinned");
  const pay = (await homeShowcase(db, now.toISOString(), options("pay"))).feed.map(job => job.pay_per_video_usd);
  const paid = pay.filter(value => value !== null);
  assert.ok(paid.every((value, i) => i === 0 || paid[i - 1]! >= value!), "highest pay first");
  assert.ok(pay.slice(paid.length).every(value => value === null), "listings without pay last");
  const show = await homeShowcase(db, now.toISOString(), options("closing"));
  assert.equal(show.options.sort, "closing");
  assert.equal(topOptions({ sort: "bogus" }).sort, "", "unknown sorts fall back to the default");
});

test("job stats count views, clicks and sent applications, and rank by pay", async () => {
  const id = await listing({ pay: 1000 });
  const event = (session: string, at: string) => db.prepare(`INSERT INTO analytics_events (id, session_id, name, origin, path, source, device, properties, occurred_at, received_at)
    VALUES (?, ?, 'job_brief_open', 'browser', ?, 'direct', 'desktop', ?, ?, ?)`).bind(crypto.randomUUID(), session, `/jobs/${id}`, JSON.stringify({ jobId: id }), at, at).run();
  await event("s1", iso(-1)); await event("s1", iso(-1)); await event("s2", iso(0));
  await db.prepare("INSERT INTO board_apply_clicks (job_id, day, clicks) VALUES (?, ?, 3)").bind(id, clickDay(now)).run();
  const stats = await jobStats(db, { id, pay_per_video_usd: 1000 }, now);
  assert.equal(stats.views, 2);
  assert.equal(stats.applies, 3);
  assert.equal(stats.payRank, 1);
  assert.equal((await jobStats(db, { id, pay_per_video_usd: null }, now)).payRank, null);
});

test("board stats: open jobs, cash listings, per-video range and best monthly pay", async () => {
  const before = (await homeShowcase(db, now.toISOString())).stats;
  await listing({ pay: 2000, videos: 3 }); // $6,000/mo, the best on the board
  await listing({ pay: 1 });
  const closed = await listing({ pay: 5000, videos: 10 });
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(iso(-1), closed).run();
  const { stats, total } = await homeShowcase(db, now.toISOString());
  assert.equal(stats.total, before.total + 2);
  assert.equal(total, stats.total);
  assert.equal(stats.cash, before.cash + 2);
  assert.equal(stats.minPay, 1);
  assert.equal(stats.maxPay, 2000);
  assert.equal(stats.maxMonthly, 6000);
});

test("ten featured spots, then checkout closes", () => {
  assert.equal(FEATURED_SPOTS, 10);
  assert.equal(spotsLeft(7), 3);
  assert.equal(spotsLeft(10), 0);
  assert.equal(spotsLeft(15), 0);
});
