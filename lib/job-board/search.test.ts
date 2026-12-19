import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { facetCounts, listBoardJobs } from "./search";
import { feedFilters } from "@/lib/public-site/feed";
import { applyJobBoardMigrations } from "./test-migrations";

test("parallel feed reads preserve pagination, out-of-range recovery, and expiry", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const { JOB_BOARD: db } = await mf.getBindings<{ JOB_BOARD: D1Database }>();
    await applyJobBoardMigrations(db);
    const now = "2026-10-25T12:00:00.000Z";
    await db.batch(Array.from({ length: 23 }, (_, i) => db.prepare("INSERT INTO board_jobs (id, status, company, title, description, created_at, updated_at, published_at) VALUES (?, 'published', 'Example', 'UGC opportunity', 'Create one product video.', ?, ?, ?)").bind(`job-${String(i).padStart(3, "0")}`, now, now, now)));
    await db.prepare("UPDATE board_jobs SET closing_at='2026-10-24T12:00:00.000Z' WHERE id='job-000'").run();
    await db.prepare("UPDATE board_jobs SET status='closed' WHERE id='job-001'").run();
    const filters = { q: "", pay: "", page: 1 };
    const first = await listBoardJobs(db, filters, now);
    assert.equal(first.total, 21);
    assert.equal(first.page, 1);
    assert.equal(first.jobs.length, 20);
    assert.equal(first.jobs[0].id, "job-002");
    for (const page of [2, 999, Infinity]) {
      const last = await listBoardJobs(db, { ...filters, page }, now);
      assert.equal(last.page, 2);
      assert.deepEqual(last.jobs.map(job => job.id), ["job-022"]);
    }
    for (const page of [0, -1, NaN]) assert.equal((await listBoardJobs(db, { ...filters, page }, now)).page, 1);
    const empty = await listBoardJobs(db, { ...filters, q: "no such role", page: 999 }, now);
    assert.equal(empty.total, 0);
    assert.equal(empty.page, 1);
    assert.deepEqual(empty.jobs, []);
  } finally { await mf.dispose(); }
});

test("the feed sorts by newest, highest pay and closing soon, and counts each facet within the other filters", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const { JOB_BOARD: db } = await mf.getBindings<{ JOB_BOARD: D1Database }>();
    await applyJobBoardMigrations(db);
    const now = "2026-10-25T12:00:00.000Z";
    const rows: [string, string, string, string | null, number | null, string | null][] = [
      // id, type, published, closing, pay per video, featured until
      ["a", "cash", "2026-10-20T00:00:00.000Z", "2026-12-01T00:00:00.000Z", 100, "2026-11-01T00:00:00.000Z"],
      ["b", "cash", "2026-10-24T00:00:00.000Z", null, 300, null],
      ["c", "affiliate", "2026-10-22T00:00:00.000Z", "2026-10-27T00:00:00.000Z", null, null],
      ["d", "mixed", "2026-10-21T00:00:00.000Z", null, null, null],
    ];
    await db.batch(rows.map(([id, type, published, closing, pay, featured]) => db.prepare("INSERT INTO board_jobs (id, status, company, title, description, compensation_type, created_at, updated_at, published_at, closing_at, pay_per_video_usd, featured_until) VALUES (?, 'published', 'Example', 'UGC opportunity', 'Create one product video.', ?, ?, ?, ?, ?, ?, ?)").bind(id, type, published, published, published, closing, pay, featured)));
    await db.batch([db.prepare("INSERT INTO board_job_tags (job_id, tag) VALUES ('a','tiktok'),('b','tiktok'),('c','instagram')")]);
    const order = async (sort: string) => (await listBoardJobs(db, { q: "", pay: "", page: 1, sort }, now)).jobs.map(job => job.id);
    // "a" is the live Featured listing: pinned first in every sort.
    assert.deepEqual(await order(""), ["a", "b", "c", "d"], "featured first, then newest");
    assert.deepEqual(await order("new"), ["a", "b", "c", "d"], "the old newest sort is the default");
    assert.deepEqual(await order("pay"), ["a", "b", "c", "d"]);
    assert.deepEqual(await order("closing"), ["a", "c", "b", "d"], "open-ended listings last");
    const later = await listBoardJobs(db, { q: "", pay: "", page: 1, sort: "pay" }, "2026-11-02T00:00:00.000Z");
    assert.deepEqual(later.jobs.map(job => job.id), ["b", "a", "d"], "after the feature ends, it sorts normally (c has closed)");
    assert.equal(feedFilters({ sort: "closing" }).sort, "closing");
    assert.equal(feedFilters({ sort: "bogus" }).sort, "");
    const facets = await facetCounts(db, { pay: "cash", tag: "tiktok" }, now);
    assert.deepEqual(facets.pay, { cash: 2 }, "pay types counted within the tiktok filter");
    assert.deepEqual(facets.tags, { tiktok: 2 }, "tags counted within the cash filter");
    assert.equal(facets.total, 2);
  } finally { await mf.dispose(); }
});
