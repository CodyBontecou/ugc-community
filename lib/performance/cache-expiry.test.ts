import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { boardFilterSnapshot, boardFilterCounts } from "../job-board/search";
import { applyJobBoardMigrations } from "../job-board/test-migrations";

test("cache deadline follows the next closing date across the entire feed", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const { JOB_BOARD: db } = await mf.getBindings<{ JOB_BOARD: D1Database }>();
    await applyJobBoardMigrations(db);
    const now = "2026-10-25T12:00:00.000Z";
    await db.batch([db.prepare("INSERT INTO board_jobs (id,status,company,title,description,created_at,updated_at,closing_at) VALUES ('closing','published','Brand','Role','Brief',?,?,?)").bind(now, now, "2026-10-25T12:00:01.500Z"),
      db.prepare("INSERT INTO board_jobs (id,status,company,title,description,created_at,updated_at,verified_at) VALUES ('open-ended','published','Brand','Role','Brief',?,?,?)").bind(now, now, "2026-10-18T12:00:03.000Z"),
      db.prepare("INSERT INTO board_jobs (id,status,company,title,description,created_at,updated_at,closing_at) VALUES ('later','published','Brand','Role','Brief',?,?,?)").bind(now, now, "2026-10-25T12:15:00.000Z")]);
    assert.equal((await boardFilterSnapshot(db, now)).validUntil, Date.parse("2026-10-25T12:00:01.500Z"));
    const next = await boardFilterSnapshot(db, "2026-10-25T12:00:02.000Z");
    assert.equal(next.counts.total, 2);
    assert.equal(next.validUntil, Date.parse("2026-10-25T12:15:00.000Z"));
    assert.deepEqual(await boardFilterCounts(db, now), { total: 3, cash: 0, tags: {}, pay: { unspecified: 3 } });
    // A listing without a closing date stays until it is closed, however long ago it was reviewed.
    const later = await boardFilterSnapshot(db, "2026-10-25T12:20:00.000Z");
    assert.equal(later.counts.total, 1);
    assert.equal(later.validUntil, Infinity);
  } finally { await mf.dispose(); }
});
