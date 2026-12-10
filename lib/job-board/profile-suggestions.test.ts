import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { pickSuggestions, profileNiches, type SuggestedJob } from "./profile-suggestions";
import { suggestionCandidates } from "./profile-suggestions-store";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const now = "2026-12-10T12:00:00.000Z";
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const job = (id: string, tags: string[], extra: Partial<SuggestedJob> = {}): SuggestedJob =>
  ({ id, company: "Brand", title: id, compensation_type: "cash", pay_per_video_usd: 50, tags, quick: false, featured: false, ...extra });

test("profile niches pick out the board's niche tags from free text", () => {
  assert.deepEqual(profileNiches("Beauty, skincare & GRWM, Fitness"), ["beauty", "fitness"]);
  assert.deepEqual(profileNiches("Parenting / mom life"), ["parenting"]);
  assert.deepEqual(profileNiches(""), []);
  assert.deepEqual(profileNiches("techno music"), [], "whole words only");
});

test("suggestions rank shared niches, then quick apply, then featured, then feed order", () => {
  const candidates = [
    job("featured-other", ["food"], { featured: true }),
    job("beauty", ["beauty", "tiktok"]),
    job("beauty-fitness", ["beauty", "fitness"]),
    job("quick-other", ["tech"], { quick: true }),
    job("plain", []),
  ];
  assert.deepEqual(pickSuggestions(candidates, "beauty, fitness").map(j => j.id), ["beauty-fitness", "beauty", "quick-other"]);
  // No niches in common: still three jobs, quick apply and featured first.
  assert.deepEqual(pickSuggestions(candidates, "gardening").map(j => j.id), ["quick-other", "featured-other", "beauty"]);
  assert.deepEqual(pickSuggestions([], "beauty"), []);
});

test("candidates are open listings the creator hasn't applied to, with tags and quick apply", async () => {
  const insert = (id: string, status: string, email: string | null, closing: string | null, featured: string | null = null) =>
    db.prepare(`INSERT INTO board_jobs(id,status,company,title,description,submitter_user_id,submitter_email,application_url,application_email,closing_at,featured_until,published_at,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, status, "Brand", `Title ${id}`, "Description", "owner", "brand@example.com", "https://brand.example/apply", email, closing, featured, now, now, now).run();
  await insert("open-quick", "published", "jobs@brand.example", null);
  await insert("open-link", "published", null, "2027-01-01T00:00:00Z", "2026-12-20T00:00:00Z");
  await insert("closed", "published", null, "2026-12-01T00:00:00Z");
  await insert("pending", "pending_review", null, null);
  await insert("applied", "published", "jobs@brand.example", null);
  await db.prepare("INSERT INTO board_job_tags(job_id, tag) VALUES('open-quick','beauty'), ('open-quick','tiktok')").run();
  await db.prepare(`INSERT INTO board_applications(id,job_id,user_id,recipient,reply_email,job_title,company,profile_json,message,status,created_at)
    VALUES('a1','applied','creator','jobs@brand.example','me@example.com','Title applied','Brand','{}','Hi','sent',?)`).bind(now).run();

  const candidates = await suggestionCandidates(db, "creator", now);
  assert.deepEqual(candidates.map(j => j.id), ["open-link", "open-quick"], "featured first; closed, pending and applied left out");
  const quick = candidates.find(j => j.id === "open-quick")!;
  assert.equal(quick.quick, true);
  assert.deepEqual(quick.tags.sort(), ["beauty", "tiktok"]);
  assert.equal(candidates[0].featured, true);
  // Another creator still sees the listing the first one applied to.
  assert.ok((await suggestionCandidates(db, "someone-else", now)).some(j => j.id === "applied"));
});
