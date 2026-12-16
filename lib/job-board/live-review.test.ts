import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { structuredInput } from "./fixtures/structured-submission";
import { structuredSubmissionSchema } from "./structured";
import { reviewJob, submitStructuredJob } from "./store";
import { reviewSchema } from "./review-schema";
import { applyJobBoardMigrations } from "./test-migrations";
import { liveReviewAuthorized, liveReviewInput, liveReviewSchema, suggestedCampaignKey } from "./live-review";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let n = 0;
const post = async (overrides: Record<string, unknown> = {}) => {
  const user = { id: `brand-${++n}`, email: `brand${n}@glowlab.com` };
  return submitStructuredJob(db, structuredSubmissionSchema.parse(structuredInput(overrides)), user, async () => "ok");
};
const read = (id: string) => db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob & { rejection_reason: string | null }>();
const review = async (id: string, extra: Record<string, unknown>) => {
  const job = (await read(id))!;
  const input = liveReviewInput(job, liveReviewSchema.parse({ id, expectedUpdatedAt: job.updated_at, ...extra }), "admin:live-terminal");
  return { input, result: await reviewJob(db, input) };
};

const SECRET = "s".repeat(40);
const withAuth = (value?: string) => new Request("https://ugc.community/api/admin/live-review", { method: "POST", headers: value ? { Authorization: value } : {} });

test("only the configured bearer token gets in", async () => {
  assert.equal(await liveReviewAuthorized(withAuth(`Bearer ${SECRET}`), SECRET), true);
  assert.equal(await liveReviewAuthorized(withAuth(`bearer ${SECRET}`), SECRET), true);
  assert.equal(await liveReviewAuthorized(withAuth(`Bearer ${SECRET}x`), SECRET), false);
  assert.equal(await liveReviewAuthorized(withAuth(SECRET), SECRET), false);
  assert.equal(await liveReviewAuthorized(withAuth(), SECRET), false);
  assert.equal(await liveReviewAuthorized(withAuth("Bearer "), ""), false, "no secret set: closed");
  assert.equal(await liveReviewAuthorized(withAuth("Bearer short"), "short"), false, "a short secret is refused");
});

test("the suggested campaign id is brand-title-month", () => {
  assert.equal(suggestedCampaignKey({ company: "Glow Lab™", title: "TikTok UGC: skincare routine!", created_at: "2026-12-16T10:00:00.000Z" }), "glow-lab-tiktok-ugc-skincare-routine-2026-12");
});

test("approving publishes the listing as submitted, with a campaign id and the reviewer's check", async () => {
  const id = await post();
  const before = (await read(id))!;
  const { input } = await review(id, { action: "publish" });
  assert.equal(reviewSchema.safeParse(input).success, true, "it is a valid admin review");
  const job = (await read(id))!;
  assert.equal(job.status, "published");
  assert.ok(job.verified_at && job.published_at);
  assert.equal(job.campaign_key, suggestedCampaignKey(before));
  for (const field of ["company", "title", "description", "compensation_type", "compensation_text", "deliverables", "eligibility", "usage_rights", "application_url", "closing_at"] as const) {
    assert.equal(job[field], before[field], `${field} is kept`);
  }
});

test("a second listing with the same brand, title and month is refused as a duplicate", async () => {
  const id = await post();
  await assert.rejects(review(id, { action: "publish" }), /Campaign already exists/);
  assert.equal((await read(id))!.status, "pending_review");
});

test("rejecting records the brand-facing reason", async () => {
  const id = await post({ title: "Rejected one" });
  await review(id, { action: "reject", rejectionReason: "  The application link is broken.  " });
  const job = (await read(id))!;
  assert.equal(job.status, "rejected");
  assert.equal(job.rejection_reason, "The application link is broken.");
  assert.equal(job.verified_at, null);
});

test("asking for changes moves the listing to needs_changes; a stale view is refused", async () => {
  const id = await post({ title: "Unclear one" });
  const job = (await read(id))!;
  await assert.rejects(reviewJob(db, liveReviewInput(job, { id, expectedUpdatedAt: "2020-01-01T00:00:00.000Z", action: "publish" }, "admin:live-terminal")), /changed/);
  await review(id, { action: "clarify", questions: [{ field: "general", message: "How many videos per creator?" }] });
  assert.equal((await read(id))!.status, "needs_changes");
  assert.equal(liveReviewSchema.safeParse({ id, expectedUpdatedAt: job.updated_at, action: "close" }).success, false, "closing stays on the admin page");
});
