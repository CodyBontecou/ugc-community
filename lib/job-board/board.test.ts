import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { submissionSchema, type BoardJob } from "./model";
import { reviewJob, submitDirectJob, type ReviewInput } from "./store";
import { boardFilterCounts, listBoardJobs } from "./search";
import { readBody, sameOrigin } from "./http";
import { agentReviewQueue, applyAgentDecision } from "./agent-review";
import { applyJobBoardMigrations } from "./test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<Pick<CloudflareEnv, "JOB_BOARD">>()).JOB_BOARD;
const now = new Date().toISOString(), future = new Date(Date.now() + 86400_000).toISOString();
const filters = { q: "", pay: "", page: 1 };
const valid = { contactEmail: "contact@example.com", company: "Direct brand", title: "Make a demo", description: "A product demo campaign", compensationType: "cash" as const, compensationText: "USD $250/video", cashAmount: 250, deliverables: "One 30-second video", eligibility: "US", usageRights: "Organic only, 30 days", applicationUrl: "https://example.com/apply", closingAt: future };
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
let submitter = 0;
// Each listing comes from its own account so the daily cap doesn't interfere.
const submit = (overrides: Partial<typeof valid> = {}) => submitDirectJob(db, { ...valid, ...overrides }, { id: `brand-${++submitter}`, email: "private@example.com" });
async function review(id: string, overrides: Partial<ReviewInput> = {}) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  return reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: "Example brand", title: `UGC role ${id}`, description: "Create an original product video for this brand's upcoming campaign.", compensationType: "cash", compensationText: "USD $250 per approved video", cashAmount: 250, deliverables: "One video", eligibility: "US, English", usageRights: "30 days organic use", applicationUrl: "https://example.com/apply", closingAt: future, campaignKey: `campaign-${id}`, notes: "Reviewed", verified: true, ...overrides });
}

test("submissions require all terms, remain pending, and cannot spoof their status", async () => {
  for (const field of ["compensationText", "deliverables", "eligibility", "usageRights"]) assert.equal(submissionSchema.safeParse({ ...valid, [field]: "" }).success, false);
  assert.equal(submissionSchema.safeParse({ ...valid, closingAt: now }).success, false);
  assert.equal(submissionSchema.safeParse({ ...valid, cashAmount: null }).success, false);
  assert.equal(submissionSchema.safeParse({ ...valid, compensationType: "unspecified" }).success, false);
  assert.equal(submissionSchema.safeParse({ ...valid, contactEmail: "not-email" }).success, false);
  assert.equal(submissionSchema.safeParse({ ...valid, applicationUrl: "javascript:alert(1)" }).success, false);
  const parsed = submissionSchema.parse({ ...valid, status: "published" });
  const id = await submitDirectJob(db, parsed, { id: "brand-user", email: "private@example.com" });
  assert.equal((await db.prepare("SELECT status FROM board_jobs WHERE id=?").bind(id).first<{ status: string }>())?.status, "pending_review");
  assert.equal((await listBoardJobs(db, filters)).total, 0);
  assert.deepEqual(await boardFilterCounts(db), { total: 0, cash: 0, tags: {}, pay: {} });
  await assert.rejects(() => review(id, { usageRights: "" }), /Listings require compensation/);
  await assert.rejects(() => review(id, { closingAt: null }), /Listings require compensation/);
  await review(id);
  assert.equal((await listBoardJobs(db, filters)).total, 1);
  assert.deepEqual(await boardFilterCounts(db), { total: 1, cash: 1, tags: {}, pay: { cash: 1 } });
  await assert.rejects(() => review(id, { expectedUpdatedAt: "2000-01-01T00:00:00.000Z" }), /Listing changed/);
});

test("the feed filters by keyword and pay, escapes wildcards, and never exposes private columns", async () => {
  const id = await submit({ company: "Filter brand" });
  await review(id, { company: "Filter brand" });
  const feed = await listBoardJobs(db, { ...filters, q: "Filter brand", pay: "cash" }); assert.equal(feed.total, 1);
  assert.equal((await listBoardJobs(db, { ...filters, q: "Filter brand", pay: "gifted_or_unpaid" })).total, 0);
  assert.equal((await listBoardJobs(db, { ...filters, q: "%" })).total, 0);
  assert.equal("submitter_email" in feed.jobs[0], false);
  assert.equal("review_notes" in feed.jobs[0], false);
});

test("listings leave the feed at their closing date, not after a review age", async () => {
  const id = await submit();
  await review(id);
  // Reviewed long ago and still open: it stays.
  await db.prepare("UPDATE board_jobs SET verified_at=? WHERE id=?").bind(new Date(Date.now() - 30 * 86400_000).toISOString(), id).run();
  assert.equal((await listBoardJobs(db, { ...filters, q: `UGC role ${id}` })).total, 1);
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(new Date(Date.now() - 1000).toISOString(), id).run();
  assert.equal((await listBoardJobs(db, { ...filters, q: `UGC role ${id}` })).total, 0);
  assert.equal((await boardFilterCounts(db)).total, (await listBoardJobs(db, filters)).total);
});

test("campaign dedupe prevents duplicate public jobs", async () => {
  const first = await submit(), second = await submit();
  await review(first, { campaignKey: "shared-campaign" });
  await assert.rejects(() => review(second, { campaignKey: "Shared-Campaign" }), /Campaign already exists/);
  await review(second, { action: "reject" });
  assert.equal((await db.prepare("SELECT status FROM board_jobs WHERE id=?").bind(second).first<{ status: string }>())?.status, "rejected");
});

test("a blank campaign identifier is generated on approval, and still catches duplicates", async () => {
  const first = await submit(), second = await submit();
  await review(first, { campaignKey: "", title: "Generated key role" });
  const row = await db.prepare("SELECT status, campaign_key FROM board_jobs WHERE id=?").bind(first).first<{ status: string; campaign_key: string }>();
  assert.equal(row?.status, "published");
  assert.match(row?.campaign_key ?? "", /^example-brand-generated-key-role-\d{4}-\d{2}$/);
  await assert.rejects(() => review(second, { campaignKey: " ", title: "Generated key role" }), /Campaign already exists/);
});

test("a refused approval names what is missing", async () => {
  const id = await submit();
  await assert.rejects(() => review(id, { campaignKey: "ab" }), { message: "Before approving, add or confirm: a unique campaign identifier (3+ characters)" });
  await assert.rejects(() => review(id, { verified: false, applicationUrl: "" }), /tick the box.*; a valid application link or email$/);
});

test("concurrent submissions enforce the daily cap atomically", async () => {
  const results = await Promise.allSettled(Array.from({ length: 6 }, () => submitDirectJob(db, { ...valid, company: "Rate limit brand" }, { id: "rate-limit-user", email: "limit@example.com" })));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 5);
  assert.equal(results.filter(result => result.status === "rejected").length, 1);
});

test("canonical app origin works behind Next while foreign origins and oversized bodies are rejected", async () => {
  const original = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = "http://127.0.0.1:3000";
  try {
    assert.equal(sameOrigin(new Request("http://localhost:3000/api", { headers: { Origin: "http://127.0.0.1:3000" } })), true);
    assert.equal(sameOrigin(new Request("http://localhost:3000/api", { headers: { Origin: "https://evil.example" } })), false);
    await assert.rejects(() => readBody(new Request("http://localhost/api", { method: "POST", body: "x".repeat(100) }), 50), /too large/);
  } finally { if (original === undefined) delete process.env.NEXT_PUBLIC_APP_URL; else process.env.NEXT_PUBLIC_APP_URL = original; }
});

test("agent reviews require fresh evidence, preserve publication gates, and can withdraw uncertain jobs", async () => {
  const id = await submit({ company: "Agent reviewed brand" });
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>(); assert.ok(job);
  const decision = {
    checkedAt: new Date().toISOString(), evidence: [] as { url: string; finding: string }[],
    review: { id: job.id, expectedUpdatedAt: job.updated_at, action: "publish", company: "Agent reviewed brand", title: "UGC brief",
      description: "Create one original video for the product launch.", compensationType: "cash", compensationText: "USD $250 per video",
      cashAmount: 250, deliverables: "One video", eligibility: "US", usageRights: "30 days organic", applicationUrl: "https://example.com/apply",
      closingAt: future, campaignKey: "agent-reviewed-campaign", notes: "Confirmed hiring and terms", verified: true },
  };
  await assert.rejects(() => applyAgentDecision(db, decision), /requires evidence/);
  await assert.rejects(() => applyAgentDecision(db, { ...decision, evidence: [{ url: "https://example.com/about", finding: "The brand's about page lists this product line." }] }), /application destination evidence/);
  decision.evidence = [{ url: "https://example.com/about", finding: "The brand's site shows this product launch." }, { url: decision.review.applicationUrl, finding: "Employer application form accepts this campaign's applications." }];
  await assert.rejects(() => applyAgentDecision(db, { ...decision, checkedAt: "2000-01-01T00:00:00.000Z" }), /within the last 24/);
  await assert.rejects(() => applyAgentDecision(db, { ...decision, review: { ...decision.review, cashAmount: null } }), /Cash compensation/);
  // Decisions written for the old external-source flow still parse; the captured source is ignored.
  await applyAgentDecision(db, { ...decision, capturedSource: { sourceKey: "reddit:old:post", revision: "r", capturedAt: now, finding: "Old captured brief." } });
  const updated = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(job.id).first<BoardJob>(); assert.ok(updated);
  assert.equal(updated.status, "published"); assert.match(updated.review_notes, /Daily agent review/);
  assert.doesNotMatch(updated.review_notes, /Old captured brief/);
  const queue = await agentReviewQueue(db);
  assert.ok(queue.jobs.some(row => row.id === job.id));
  assert.ok(queue.jobs.every(row => !("submitter_email" in row) && !("submitter_user_id" in row)));
  // The unattended reviewer holds paid Featured listings to a higher bar, so the queue must say which they are.
  assert.equal(queue.jobs.find(row => row.id === job.id)?.featured_paid, 0);
  await assert.rejects(() => applyAgentDecision(db, { ...decision, review: { ...decision.review, action: "defer", expectedUpdatedAt: "2000-01-01T00:00:00.000Z" } }), /Listing changed/);
  await applyAgentDecision(db, { ...decision, evidence: [], review: { ...decision.review, action: "defer", expectedUpdatedAt: updated.updated_at, notes: "Application form is inaccessible; retry next daily run." } });
  const held = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(job.id).first<BoardJob>(); assert.ok(held);
  assert.equal(held.status, "pending_review"); assert.equal(held.verified_at, null);
  assert.equal((await listBoardJobs(db, { ...filters, q: "Agent reviewed brand" })).total, 0);
});

test("the agent publishes a quick-apply listing with no application page on brand-website evidence", async () => {
  const id = await submit({ company: "Quick apply brand" });
  await db.prepare("UPDATE board_jobs SET application_url='', application_email='casting@quickapply.example', company_website='https://www.quickapply.example/' WHERE id=?").bind(id).run();
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>(); assert.ok(job);
  const decision = {
    checkedAt: new Date().toISOString(), evidence: [{ url: "https://elsewhere.example/post", finding: "A post mentions this brand's creator program." }],
    review: { id: job.id, expectedUpdatedAt: job.updated_at, action: "publish", company: "Quick apply brand", title: "UGC brief",
      description: "Create one original video for the product launch.", compensationType: "cash", compensationText: "USD $250 per video",
      cashAmount: 250, deliverables: "One video", eligibility: "US", usageRights: "30 days organic", applicationUrl: "", applicationEmail: "casting@quickapply.example",
      closingAt: future, campaignKey: "quick-apply-campaign", notes: "Confirmed the brand and terms", verified: true },
  };
  await assert.rejects(() => applyAgentDecision(db, decision), /brand website/);
  await assert.rejects(() => applyAgentDecision(db, { ...decision, review: { ...decision.review, applicationEmail: "" } }), /application destination evidence/);
  await applyAgentDecision(db, { ...decision, evidence: [{ url: "https://quickapply.example/about", finding: "The brand's site shows this product launch." }] });
  const published = await db.prepare("SELECT status, application_url, application_email FROM board_jobs WHERE id=?").bind(id).first<Record<string, string>>();
  assert.deepEqual({ ...published }, { status: "published", application_url: "", application_email: "casting@quickapply.example" });
});
