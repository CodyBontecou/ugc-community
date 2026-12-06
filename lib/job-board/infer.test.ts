import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { fillInferredTerms, inferPayPerVideoUsd, inferTags, type InferSource } from "./infer";

// Pay and tags for listings saved without structured terms. The texts follow the wording of real older listings.

const listing = (fields: Partial<InferSource>): InferSource => ({
  company: "Acme", title: "UGC creators", description: "", deliverables: "", eligibility: "",
  compensation_type: "cash", compensation_text: "", cash_amount: null, applicant_countries: null, ...fields,
});
const pay = (fields: Partial<InferSource>) => inferPayPerVideoUsd(listing(fields));

test("per-video pay is read when the guaranteed amount is stated per video", () => {
  assert.equal(pay({ cash_amount: 100, compensation_text: "$100 USD per approved video. Creators receive 100% of their agreed rate." }), 100);
  assert.equal(pay({ compensation_type: "mixed", cash_amount: 20, compensation_text: "$20 for each original video posted on the campaign accounts.\nAdditional view-based bonuses, starting at $10 for 10,000 views and reaching up to $1,500 per video." }), 20);
  // A range: the guaranteed amount is the low end. The ad-usage bonus is another amount and is ignored.
  assert.equal(pay({ cash_amount: 10, compensation_text: "$10–15 USD per video, paid monthly. Plus $50 per video if we use it in paid ad campaigns." }), 10);
  assert.equal(pay({ cash_amount: 40, compensation_text: "€40/video" }), 43.2);
  assert.equal(pay({ cash_amount: 300, compensation_text: "£300 for 3 videos" }), 127);
});

test("period pay is divided by the videos asked for in that period, using the larger count of a range", () => {
  assert.equal(pay({ compensation_type: "mixed", cash_amount: 1000, compensation_text: "$1,000/month base rate plus view-milestone bonuses ($50 at 100K).", deliverables: "60 short videos a month." }), 16.67);
  assert.equal(pay({ cash_amount: 450, compensation_text: "$450 per month", deliverables: "30–45 short-form videos per month" }), 10);
  assert.equal(pay({ cash_amount: 200, compensation_text: "$200 a week", deliverables: "4 videos per week" }), 50);
});

test("no pay is inferred without a clear guaranteed amount per video", () => {
  // The monthly amount isn't the guaranteed amount, and the trial fee has no unit.
  assert.equal(pay({ cash_amount: 100, compensation_text: "$100 after a successful 14-day trial, then $500/month ongoing.", deliverables: "Volume shared during onboarding." }), null);
  // A monthly fee with no video count.
  assert.equal(pay({ cash_amount: 500, compensation_text: "$500/month", deliverables: "Short videos for our app." }), null);
  // Not guaranteed cash.
  assert.equal(pay({ compensation_type: "affiliate", compensation_text: "Creators get a fixed fee per video ($10-50+, set when invited)." }), null);
  assert.equal(pay({ compensation_type: "performance_only", compensation_text: "Up to USD 120 for every 15 short-form videos" }), null);
  // No currency, or an amount that isn't the stated cash amount.
  assert.equal(pay({ cash_amount: 100, compensation_text: "100 per video" }), null);
  assert.equal(pay({ cash_amount: 100, compensation_text: "$150 per video" }), null);
});

test("tags come from the platforms named, niches mentioned twice or in the title, and worldwide eligibility", () => {
  assert.deepEqual(inferTags(listing({
    company: "DLOOK", title: "Dlook UGC jobs",
    description: "DLOOK is a fashion and lifestyle app designed to make getting dressed easier. It helps women make better outfit choices. Creators set up new Instagram and TikTok accounts.",
    deliverables: "App Demo: A short screen recording showing DLOOK in action.", applicant_countries: '["US","GB"]',
    eligibility: "Selected Tier 1 markets",
  })), ["tiktok", "instagram", "fashion", "apps"]);
  assert.deepEqual(inferTags(listing({
    title: "UGC x Nexa Collabs", description: "Experience with TikTok, Instagram Reels, or YouTube Shorts.",
    eligibility: "Open to creators worldwide, including beginners.",
  })), ["tiktok", "instagram", "youtube", "worldwide"]);
  // One passing mention isn't a niche, and a listing limited to countries isn't worldwide whatever it says.
  assert.deepEqual(inferTags(listing({ description: "Everything happening in your city. Shows. Food. Pop-ups.", eligibility: "Creators worldwide", applicant_countries: '["US"]' })), []);
  assert.deepEqual(inferTags(listing({ eligibility: "This campaign is not open worldwide." })), []);
  assert.deepEqual(inferTags(listing({ title: "Women's Health UGC Creators" })), ["wellness"]);
});

let mf: Miniflare, db: D1Database;
before(async () => {
  mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
  await applyJobBoardMigrations(db);
});
after(async () => { await mf.dispose(); });

async function insert(id: string, fields: Record<string, unknown>) {
  const row = { company: "Acme", title: "UGC creators", description: "", compensation_type: "cash", compensation_text: "", cash_amount: null, deliverables: "",
    eligibility: "", usage_rights: "", application_url: "https://acme.example/apply", status: "published", created_at: "2026-11-01T00:00:00.000Z", updated_at: "2026-11-01T00:00:00.000Z", ...fields };
  const names = Object.keys(row);
  await db.prepare(`INSERT INTO board_jobs (id, ${names.join(", ")}) VALUES (?, ${names.map(() => "?").join(", ")})`).bind(id, ...Object.values(row)).run();
}
const tagsOf = async (id: string) => (await db.prepare("SELECT tag FROM board_job_tags WHERE job_id=? ORDER BY tag").bind(id).all<{ tag: string }>()).results.map(r => r.tag);
const payOf = async (id: string) => (await db.prepare("SELECT pay_per_video_usd AS p FROM board_jobs WHERE id=?").bind(id).first<{ p: number | null }>())!.p;

test("the cron fill reads each older listing once and keeps what an admin set", async () => {
  await insert("older", { cash_amount: 20, compensation_text: "$20 for each original video", description: "Post on TikTok for our app. The app helps you study." });
  await insert("admin-set", { cash_amount: 20, compensation_text: "$20 per video", description: "TikTok videos", pay_per_video_usd: 25 });
  await db.prepare("INSERT INTO board_job_tags (job_id, tag) VALUES ('admin-set', 'beauty')").run();
  await insert("structured", { cash_amount: 20, compensation_text: "$20 per video", description: "TikTok videos", submission_terms: "{}" });

  assert.equal(await fillInferredTerms(db), 2);
  assert.equal(await payOf("older"), 20);
  assert.deepEqual(await tagsOf("older"), ["apps", "tiktok"]);
  assert.equal(await payOf("admin-set"), 25);
  assert.deepEqual(await tagsOf("admin-set"), ["beauty"]);
  assert.equal(await payOf("structured"), null);
  assert.deepEqual(await tagsOf("structured"), []);

  // Looked at once: tags an admin clears later aren't put back.
  await db.prepare("DELETE FROM board_job_tags WHERE job_id='older'").run();
  assert.equal(await fillInferredTerms(db), 0);
  assert.deepEqual(await tagsOf("older"), []);
});
