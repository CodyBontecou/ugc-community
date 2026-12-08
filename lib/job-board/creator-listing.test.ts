import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { saveCreatorProfile } from "./profiles";
import { homeCreators } from "./creator-listing";

const profile = (name: string, searchable = true) => ({ name, headline: "Beauty UGC creator", bio: "Honest product demos.", location: "Austin, TX",
  niches: "beauty", availability: "", instagram: "https://instagram.com/example", tiktok: "", youtube: "", portfolio: "", searchable });

test("homepage creators: only listed, active creators, capped, with the full total", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    await applyJobBoardMigrations(db);
    for (const [id, status] of [["a", "active"], ["b", "active"], ["c", "active"], ["hidden", "active"], ["banned", "suspended"]])
      await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status) VALUES (?, ?, ?, 1, 0, 0, ?)").bind(id, id, `${id}@example.com`, status).run();
    for (const id of ["a", "b", "c", "banned"]) await saveCreatorProfile(db, id, profile(`Creator ${id}`));
    await saveCreatorProfile(db, "hidden", profile("Hidden", false));

    const all = await homeCreators(db);
    assert.equal(all.total, 3);
    assert.deepEqual(all.creators.map(c => c.profile.name).sort(), ["Creator a", "Creator b", "Creator c"]);
    // No portfolio, verified work or brand kit yet: the cards still load, with empty extras.
    assert.deepEqual(all.creators[0].extras, { verified: 0, videos: 0, formats: [], thumbnails: [], publicRate: null });
    // The card row: the four most recently updated (here all three), newest first.
    assert.equal(all.recent.length, 3);
    assert.ok(all.recent.every((c, i) => i === 0 || all.recent[i - 1].updatedAt >= c.updatedAt));
    const capped = await homeCreators(db, 2);
    assert.equal(capped.creators.length, 2);
    assert.equal(capped.total, 3);
  } finally { await mf.dispose(); }
});
