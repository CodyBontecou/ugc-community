import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { getCreatorProfile, listPublicCreators, publicCreator, publicSlug, saveCreatorProfile } from "./profiles";

async function withDb(run: (db: D1Database) => Promise<void>) {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try { await run((await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD); } finally { await mf.dispose(); }
}
const profile = (name: string) => ({ name, headline: "Beauty UGC creator", bio: "I film honest product demos for skincare brands.", location: "Austin, TX",
  niches: "beauty, skincare", availability: "", instagram: "https://instagram.com/example", tiktok: "", youtube: "", portfolio: "" });
const addUser = (db: D1Database, id: string, status = "active") =>
  db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status) VALUES (?, ?, ?, 1, 0, 0, ?)").bind(id, id, `${id}@example.com`, status).run();

test("public slugs are readable, ASCII and unique per call", () => {
  assert.equal(publicSlug("Maya López", () => "abc123"), "maya-lopez-abc123");
  assert.equal(publicSlug("  ★★★ ", () => "abc123"), "creator-abc123");
  assert.match(publicSlug("A".repeat(80)), /^a{40}-[a-z0-9]{6}$/);
});

test("profiles stay out of the directory until the creator opts in, and leave it when they opt out", () => withDb(async db => {
  await applyJobBoardMigrations(db);
  await addUser(db, "u1");
  const first = await saveCreatorProfile(db, "u1", profile("Maya López"));
  assert.equal(first.searchable, false); assert.equal(first.publicSlug, null);
  assert.deepEqual(await listPublicCreators(db), []);

  const listed = await saveCreatorProfile(db, "u1", { ...profile("Maya López"), searchable: true });
  assert.equal(listed.searchable, true); assert.match(listed.publicSlug!, /^maya-lopez-[a-z0-9]{6}$/);
  assert.equal((await publicCreator(db, listed.publicSlug!))?.profile.name, "Maya López");
  assert.deepEqual((await listPublicCreators(db)).map(c => c.slug), [listed.publicSlug]);

  // Saving without the field keeps the choice; renaming keeps the URL.
  const renamed = await saveCreatorProfile(db, "u1", profile("Maya L"));
  assert.equal(renamed.searchable, true); assert.equal(renamed.publicSlug, listed.publicSlug);

  await saveCreatorProfile(db, "u1", { ...profile("Maya L"), searchable: false });
  assert.equal(await publicCreator(db, listed.publicSlug!), null);
  assert.deepEqual(await listPublicCreators(db), []);
  // Opting back in reuses the same URL.
  assert.equal((await saveCreatorProfile(db, "u1", { ...profile("Maya L"), searchable: true })).publicSlug, listed.publicSlug);
  assert.equal((await getCreatorProfile(db, "u1"))?.searchable, true);
}));

test("suspended and deleted accounts never appear, and bad slugs are rejected", () => withDb(async db => {
  await applyJobBoardMigrations(db);
  await addUser(db, "ok"); await addUser(db, "suspended", "suspended");
  const ok = await saveCreatorProfile(db, "ok", { ...profile("Ok"), searchable: true });
  const bad = await saveCreatorProfile(db, "suspended", { ...profile("Bad"), searchable: true });
  const orphan = await saveCreatorProfile(db, "no-user-row", { ...profile("Gone"), searchable: true });
  assert.equal(await publicCreator(db, bad.publicSlug!), null);
  assert.equal(await publicCreator(db, orphan.publicSlug!), null);
  assert.deepEqual((await listPublicCreators(db)).map(c => c.slug), [ok.publicSlug]);
  for (const slug of ["", "UPPER", "a/b", "x".repeat(61), "' OR 1=1 --"]) assert.equal(await publicCreator(db, slug), null, slug);
}));
