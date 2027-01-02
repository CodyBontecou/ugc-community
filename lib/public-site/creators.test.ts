import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { saveCreatorProfile } from "../job-board/profiles";
import { homeCreators } from "./creators";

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
    // No verified work or brand kit yet: defaults. Links come through as saved; the profile keeps only what the view shows.
    assert.equal(all.creators[0].verified, 0);
    assert.deepEqual(all.creators[0].brand, { photo: null, header: null, accent: null });
    assert.equal(all.creators[0].profile.instagram, "https://instagram.com/example");
    // The card row: the four most recently updated (here all three), newest first.
    assert.equal(all.recent.length, 3);
    assert.ok(all.recent.every((c, i) => i === 0 || all.recent[i - 1].updatedAt >= c.updatedAt));
    const capped = await homeCreators(db, 2);
    assert.equal(capped.creators.length, 2);
    assert.equal(capped.total, 3);
    // Signed-out visitors get the newest, not the most verified.
    await db.prepare("UPDATE board_creator_profiles SET updated_at='2099-01-01T00:00:00.000Z' WHERE user_id='b'").run();
    assert.equal((await homeCreators(db, 1, "recent")).creators[0].profile.name, "Creator b");
    // Read without the schema: a stored link that isn't http(s) is dropped, and an unreadable profile is skipped.
    await db.prepare("UPDATE board_creator_profiles SET profile_json=json_set(profile_json, '$.tiktok', 'javascript:alert(1)') WHERE user_id='a'").run();
    await db.prepare("UPDATE board_creator_profiles SET profile_json='{' WHERE user_id='c'").run();
    const lenient = await homeCreators(db);
    assert.equal(lenient.creators.find(c => c.profile.name === "Creator a")?.profile.tiktok, "");
    assert.ok(!lenient.creators.some(c => c.profile.name === "Creator c"));
  } finally { await mf.dispose(); }
});
