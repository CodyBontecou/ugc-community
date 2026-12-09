import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { featuredJobs, homeShowcase, jobStats } from "./showcase";
import { clickDay } from "./apply-clicks";
import { heroStats } from "./showcase-display";
import { FEATURED_SPOTS, spotsLeft } from "./featured-terms";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const now = new Date("2026-12-07T12:00:00.000Z");
const iso = (days: number) => new Date(now.getTime() + days * 86400_000).toISOString();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let n = 0;
/** A published listing, `age` days old, paying `pay` USD per video. */
async function listing({ pay = null as number | null, age = 1, featuredDays = 0, paidAt = iso(-1), videos = null as number | null } = {}) {
  n++;
  const id = await submitDirectJob(db, {
    contactEmail: "brand@example.com", company: `Brand ${n}`, title: `Role ${n}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: iso(30),
  }, { id: `brand-${n}`, email: "brand@example.com" });
  await db.prepare(`UPDATE board_jobs SET status='published', published_at=?, pay_per_video_usd=?, featured_until=?, featured_paid_at=?, submission_terms=? WHERE id=?`)
    .bind(iso(-age), pay, featuredDays ? iso(featuredDays) : null, featuredDays ? paidAt : null, videos ? JSON.stringify({ deliverables: { videos, per: "month" } }) : null, id).run();
  return id;
}

test("featured rail lists live features only, newest payment first", async () => {
  const older = await listing({ featuredDays: 5, paidAt: iso(-3) });
  const newer = await listing({ featuredDays: 5, paidAt: iso(-1) });
  await listing({ featuredDays: -1 }); // ended
  await listing();
  const ids = (await featuredJobs(db, 20, now.toISOString())).map(job => job.id);
  assert.deepEqual(ids, [newer, older]);
});

test("homepage rows: newest first, best paid first, with video counts", async () => {
  const top = await listing({ pay: 90, age: 2, videos: 30 });
  await listing({ pay: 10, age: 0.5 });
  const show = await homeShowcase(db, now.toISOString());
  const row = show.feed.find(job => job.id === top)!;
  assert.equal(row.videos, 30);
  assert.equal(row.video_period, "month");
  assert.equal(show.highest[0].id, top);
  assert.ok(Date.parse(show.recent[0].published_at!) >= Date.parse(show.recent[1].published_at!));
  assert.ok(show.highest.length >= 2 && show.highest.length <= 8);
  assert.ok(show.total >= 6);
});

test("job table: live Featured listings pinned first, then everything else newest first, whatever the pay", async () => {
  const oldFeatured = await listing({ age: 20, featuredDays: 5 });
  const rich = await listing({ pay: 500, age: 10 });
  const fresh = await listing({ age: 0.1 });
  await listing({ age: 0.2, featuredDays: -1 }); // feature ended: back in date order
  const { feed } = await homeShowcase(db, now.toISOString());
  const featured = feed.filter(job => job.featured_until && job.featured_until > now.toISOString());
  assert.ok(featured.some(job => job.id === oldFeatured));
  assert.deepEqual(feed.slice(0, featured.length).map(job => job.id), featured.map(job => job.id));
  const rest = feed.slice(featured.length);
  const at = (job: (typeof rest)[number]) => Date.parse(job.bumped_at || job.published_at!);
  assert.ok(rest.every((job, i) => i === 0 || at(rest[i - 1]) >= at(job)), "the rest is newest first");
  assert.ok(rest.findIndex(job => job.id === fresh) < rest.findIndex(job => job.id === rich), "pay does not move a job up");
});

test("job stats count views, clicks and sent applications, by day, and rank by pay", async () => {
  const id = await listing({ pay: 1000 });
  const event = (session: string, at: string) => db.prepare(`INSERT INTO analytics_events (id, session_id, name, origin, path, source, device, properties, occurred_at, received_at)
    VALUES (?, ?, 'job_brief_open', 'browser', ?, 'direct', 'desktop', ?, ?, ?)`).bind(crypto.randomUUID(), session, `/jobs/${id}`, JSON.stringify({ jobId: id }), at, at).run();
  await event("s1", iso(-1)); await event("s1", iso(-1)); await event("s2", iso(0));
  await db.prepare("INSERT INTO board_apply_clicks (job_id, day, clicks) VALUES (?, ?, 3)").bind(id, clickDay(now)).run();
  const stats = await jobStats(db, { id, pay_per_video_usd: 1000 }, now);
  assert.equal(stats.views, 2);
  assert.equal(stats.applies, 3);
  assert.equal(stats.payRank, 1);
  assert.equal(stats.daily.length, 30);
  assert.equal(stats.daily.at(-1)?.day, clickDay(now));
  assert.equal(stats.daily.at(-1)?.applies, 3);
  assert.equal(stats.daily.reduce((sum, d) => sum + d.views, 0), 2);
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

test("hero stat line: live numbers, weak ones left out", () => {
  const board = { total: 14, cash: 9, minPay: 5, maxPay: 100, maxMonthly: 1500 };
  const text = (line: ReturnType<typeof heroStats>) => line.map(s => [s.before, s.value, s.after].filter(Boolean).join(" ")).join(" · ");
  assert.equal(text(heroStats(board)), "14 open jobs · 9 pay cash · $5–$100 per video · up to $1,500/mo");
  assert.deepEqual(heroStats({ ...board, total: 9 }), [], "a thin board shows no line");
  assert.deepEqual(heroStats(null), []);
  assert.equal(text(heroStats({ ...board, cash: 2, maxMonthly: 400 })), "14 open jobs · $5–$100 per video");
  assert.equal(text(heroStats({ ...board, minPay: 16.67, maxPay: 16.67, maxMonthly: null })), "14 open jobs · 9 pay cash · $17 per video");
  assert.equal(text(heroStats({ ...board, minPay: null, maxPay: null })), "14 open jobs · 9 pay cash · up to $1,500/mo");
});

test("ten featured spots, then checkout closes", () => {
  assert.equal(FEATURED_SPOTS, 10);
  assert.equal(spotsLeft(7), 3);
  assert.equal(spotsLeft(10), 0);
  assert.equal(spotsLeft(15), 0);
});
