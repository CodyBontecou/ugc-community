import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { structuredInput } from "./fixtures/structured-submission";
import { structuredSubmissionSchema } from "./structured";
import { reviewJob, submitStructuredJob, SubmissionError, type ReviewInput } from "./store";
import { agentReviewQueue, applyAgentDecision } from "./agent-review";
import { reviewSchema } from "./review-schema";
import { applyJobBoardMigrations } from "./test-migrations";
import { relistDraft } from "./listing-actions";
import { clarificationEmail, clarificationsFor, expireNeedsChanges, openClarification, sendPendingClarifications, ClarifyError, type ClarificationMessage } from "./clarifications";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const parse = (overrides: Record<string, unknown> = {}) => structuredSubmissionSchema.parse(structuredInput(overrides));
let n = 0;
const post = async (overrides: Record<string, unknown> = {}) => {
  const user = { id: `brand-${++n}`, email: `brand${n}@glowlab.com` };
  return { user, id: await submitStructuredJob(db, parse(overrides), user, async () => "ok") };
};
const read = (id: string) => db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<{ status: string; updated_at: string; title: string; review_notes: string; verified_at: string | null }>();
async function ask(id: string, overrides: Partial<ReviewInput> = {}) {
  const job = await read(id);
  return reviewJob(db, { id, expectedUpdatedAt: job!.updated_at, action: "clarify", company: "", title: "", description: "", compensationType: "cash", compensationText: "", cashAmount: null,
    deliverables: "", eligibility: "", usageRights: "", applicationUrl: "", closingAt: null, campaignKey: "", notes: "Deliverables look like defaults", verified: false,
    questions: [{ field: "videos", message: "What exactly will creators make?" }], actor: "admin:reviewer-1", ...overrides });
}
const ago = (id: string, hours: number) => db.prepare("UPDATE board_job_clarifications SET created_at=?, expires_at=? WHERE job_id=?")
  .bind(new Date(Date.now() - hours * 3600_000).toISOString(), new Date(Date.now() + 14 * 86400_000 - hours * 3600_000).toISOString(), id).run();

test("clarify moves a pending listing to needs_changes, records the round and keeps the notes", async () => {
  const { id } = await post();
  await ask(id);
  const job = await read(id);
  assert.equal(job?.status, "needs_changes");
  assert.equal(job?.review_notes, "Deliverables look like defaults");
  const [round] = (await clarificationsFor(db, [id])).get(id)!;
  assert.equal(round.round, 1);
  assert.equal(round.created_by, "admin:reviewer-1");
  assert.deepEqual(round.questions, [{ field: "videos", message: "What exactly will creators make?" }]);
  assert.equal(round.sent_at, null);
  assert.ok(Date.parse(round.expires_at) - Date.parse(round.created_at) === 14 * 86400_000);
  const { listBoardJobs } = await import("./search");
  assert.equal((await listBoardJobs(db, { q: "", pay: "", page: 1 })).jobs.some(item => item.id === id), false, "not public");
});

test("clarify only works from pending_review, needs 1-4 questions and a recorded reviewer", async () => {
  const { id } = await post();
  await assert.rejects(ask(id, { questions: [] }), ClarifyError);
  await assert.rejects(ask(id, { questions: Array.from({ length: 5 }, () => ({ field: "general" as const, message: "Why?!" })) }), ClarifyError);
  await assert.rejects(ask(id, { questions: undefined }), ClarifyError);
  await assert.rejects(ask(id, { actor: undefined }), /reviewer recorded/);
  await assert.rejects(ask(id, { expectedUpdatedAt: "2020-01-01T00:00:00.000Z" }), /changed/);
  assert.equal(reviewSchema.safeParse({ id, expectedUpdatedAt: new Date().toISOString(), action: "clarify", company: "", title: "", description: "", compensationType: "cash", compensationText: "", cashAmount: null,
    deliverables: "", eligibility: "", usageRights: "", applicationUrl: "", closingAt: null, campaignKey: "", notes: "", verified: false, questions: [{ field: "nope", message: "x" }] }).success, false);
  await db.prepare("UPDATE board_jobs SET status='published' WHERE id=?").bind(id).run();
  await assert.rejects(ask(id), /awaiting review/);
  await db.prepare("UPDATE board_jobs SET status='rejected' WHERE id=?").bind(id).run();
  await assert.rejects(ask(id), /awaiting review/);
});

test("a paid Featured listing is never sent back for changes, by an admin or the agent", async () => {
  const { id } = await post();
  await db.prepare("UPDATE board_jobs SET featured_paid_at=? WHERE id=?").bind(new Date().toISOString(), id).run();
  await assert.rejects(ask(id), /Paid Featured/);
  const job = await read(id);
  await assert.rejects(applyAgentDecision(db, { checkedAt: new Date().toISOString(), evidence: [], review: { id, expectedUpdatedAt: job!.updated_at, action: "clarify", company: "", title: "", description: "",
    compensationType: "cash", compensationText: "", cashAmount: null, deliverables: "", eligibility: "", usageRights: "", applicationUrl: "", closingAt: null, campaignKey: "", notes: "Ask", verified: false,
    questions: [{ field: "general", message: "Is this a real campaign?" }] } }), /Paid Featured/);
  assert.equal((await read(id))?.status, "pending_review");
  await db.prepare("UPDATE board_jobs SET featured_refunded_at=? WHERE id=?").bind(new Date().toISOString(), id).run();
  await ask(id);
  assert.equal((await read(id))?.status, "needs_changes", "a refunded feature is not paid any more");
});

test("at most two rounds, and not within 72 hours of the last one", async () => {
  const { user, id } = await post();
  await ask(id);
  // The brand answers, which puts the listing back in review.
  await submitStructuredJob(db, parse({ deliverables: { ...parse().deliverables, notes: "Three videos" } }), user, async () => "ok", id);
  await assert.rejects(ask(id), /72 hours/);
  await ago(id, 71);
  await assert.rejects(ask(id), /72 hours/);
  await ago(id, 73);
  await ask(id, { questions: [{ field: "usageDuration", message: "How long can you use the videos?" }] });
  assert.deepEqual((await clarificationsFor(db, [id])).get(id)!.map(round => round.round), [1, 2]);
  await submitStructuredJob(db, parse(), user, async () => "ok", id);
  await ago(id, 200);
  await assert.rejects(ask(id), /Already asked 2 times/);
  assert.equal((await read(id))?.status, "pending_review", "the reviewer has to publish, reject or close now");
});

test("the agent can clarify and sees earlier questions, without emails or account ids", async () => {
  const { id } = await post();
  const job = await read(id);
  await applyAgentDecision(db, { checkedAt: new Date().toISOString(), evidence: [], review: { id, expectedUpdatedAt: job!.updated_at, action: "clarify", company: "", title: "", description: "",
    compensationType: "cash", compensationText: "", cashAmount: null, deliverables: "", eligibility: "", usageRights: "", applicationUrl: "", closingAt: null, campaignKey: "", notes: "Not a concrete campaign", verified: false,
    questions: [{ field: "general", message: "Is there a concrete campaign?" }] } });
  assert.equal((await read(id))?.status, "needs_changes");
  assert.equal((await clarificationsFor(db, [id])).get(id)![0].created_by, "agent");
  // Back in the queue after the brand answers.
  await db.prepare("UPDATE board_jobs SET status='pending_review' WHERE id=?").bind(id).run();
  const queue = await agentReviewQueue(db);
  const listing = queue.jobs.find(item => item.id === id)!;
  assert.deepEqual(listing.clarifications.map(round => ({ round: round.round, questions: round.questions })), [{ round: 1, questions: [{ field: "general", message: "Is there a concrete campaign?" }] }]);
  assert.doesNotMatch(JSON.stringify(listing.clarifications), /@|brand-\d|created_by|admin:|agent|submitter/);
  assert.equal("submitter_email" in listing || "submitter_user_id" in listing, false);
});

test("resubmitting updates that listing, re-runs the review flags, returns it to review and records the answer", async () => {
  const { user, id } = await post({ title: "Original title" });
  await ask(id);
  const form = await openClarification(db, id, user.id);
  assert.equal(form?.round, 1);
  assert.equal(await openClarification(db, id, "someone-else"), null);
  const before = await db.prepare("SELECT COUNT(*) AS n FROM board_jobs").first<{ n: number }>();
  await submitStructuredJob(db, parse({ title: "Fixed title", applicationUrl: "https://glowlab.com/creators?ref=x" }), user, async () => "ok", id);
  const after = await db.prepare("SELECT COUNT(*) AS n FROM board_jobs").first<{ n: number }>();
  assert.equal(after?.n, before?.n, "no new listing");
  const job = await db.prepare("SELECT status, title, application_url, review_flags FROM board_jobs WHERE id=?").bind(id).first<{ status: string; title: string; application_url: string; review_flags: string }>();
  assert.equal(job?.status, "pending_review");
  assert.equal(job?.title, "Fixed title");
  assert.equal(job?.application_url, "https://glowlab.com/creators", "referral parameters are stripped again");
  assert.match(job!.review_flags, /referral|tracking|param/i);
  const [round] = (await clarificationsFor(db, [id])).get(id)!;
  assert.ok(round.answered_at);
  assert.equal(round.outcome, "answered");
  assert.equal(await openClarification(db, id, user.id), null);
});

test("someone else's account can't resubmit, nor can a listing that isn't waiting for changes", async () => {
  const { user, id } = await post();
  await ask(id);
  await assert.rejects(submitStructuredJob(db, parse({ title: "Hijacked" }), { id: "intruder", email: "x@evil.com" }, async () => "ok", id), SubmissionError);
  assert.equal((await read(id))?.status, "needs_changes");
  assert.equal((await read(id))?.title, "3 TikToks for our new serum");
  const other = await post();
  await assert.rejects(submitStructuredJob(db, parse(), other.user, async () => "ok", other.id), SubmissionError, "pending, not needs_changes");
  await submitStructuredJob(db, parse(), user, async () => "ok", id);
  await assert.rejects(submitStructuredJob(db, parse(), user, async () => "ok", id), SubmissionError, "already resubmitted");
});

test("the form opens prefilled for the owner, including a closing date that is still ahead", async () => {
  const { user, id } = await post();
  await ask(id);
  const draft = await relistDraft(db, id, user.id);
  assert.ok(draft?.some(([name, value]) => name === "title" && value === "3 TikToks for our new serum"));
  assert.ok(draft?.some(([name]) => name === "closingDate"));
  assert.equal(await relistDraft(db, id, "someone-else"), null);
});

test("a listing nobody fixes within 14 days is closed as expired, one that was answered is not", async () => {
  const { id } = await post();
  await ask(id);
  assert.equal(await expireNeedsChanges(db), 0);
  await ago(id, 13 * 24);
  assert.equal(await expireNeedsChanges(db), 0, "13 days in");
  await ago(id, 15 * 24);
  assert.equal(await expireNeedsChanges(db), 1);
  const job = await read(id);
  assert.equal(job?.status, "closed");
  assert.match(job!.review_notes, /no response/);
  assert.equal((await clarificationsFor(db, [id])).get(id)![0].outcome, "expired");
  assert.equal(await expireNeedsChanges(db), 0, "only once");
  const answered = await post();
  await ask(answered.id);
  await submitStructuredJob(db, parse(), answered.user, async () => "ok", answered.id);
  await ago(answered.id, 15 * 24);
  assert.equal(await expireNeedsChanges(db), 0);
  assert.equal((await read(answered.id))?.status, "pending_review");
});

test("publishing, rejecting or closing a listing that is waiting for changes ends the open round", async () => {
  const { id } = await post();
  await ask(id);
  const job = await read(id);
  await reviewJob(db, { id, expectedUpdatedAt: job!.updated_at, action: "reject", company: "Glow Lab", title: "x", description: "y", compensationType: "cash", compensationText: "z", cashAmount: 5,
    deliverables: "a", eligibility: "b", usageRights: "c", applicationUrl: "https://glowlab.com", closingAt: null, campaignKey: "", notes: "", verified: false });
  assert.equal((await clarificationsFor(db, [id])).get(id)![0].outcome, "rejected");
});

test("emails go out once per round, from the board address with the reply-to, and a failed send is retried", async () => {
  const { id } = await post({ title: "Serum launch" });
  await ask(id, { questions: [{ field: "videos", message: "What will creators make?" }, { field: "general", message: "Is this a real campaign?" }] });
  // Rounds from the other tests are not what this one is about.
  await db.prepare("UPDATE board_job_clarifications SET sent_at=created_at WHERE job_id<>?").bind(id).run();
  const sent: ClarificationMessage[] = [];
  let fail = true;
  const send = async (message: ClarificationMessage) => { if (fail) throw new Error("down"); sent.push(message); };
  assert.deepEqual(await sendPendingClarifications(db, send, { replyTo: "jobs-replies@ugc.community" }), { sent: 0, failed: 1 });
  assert.equal((await clarificationsFor(db, [id])).get(id)![0].sent_at, null, "released for the next run");
  fail = false;
  assert.deepEqual(await sendPendingClarifications(db, send, { replyTo: "jobs-replies@ugc.community" }), { sent: 1, failed: 0 });
  assert.deepEqual(await sendPendingClarifications(db, send), { sent: 0, failed: 0 }, "not twice");
  const [message] = sent;
  assert.match(message.to, /@glowlab\.com$/);
  assert.equal(message.from.email, "jobs@ugc.community");
  assert.equal(message.replyTo, "jobs-replies@ugc.community");
  assert.match(message.html, new RegExp(`https://ugc.community/post-job\\?from=${id}`));
  assert.ok((await clarificationsFor(db, [id])).get(id)![0].sent_at);
});

test("the clarification email names the listing, lists the questions, links to the form and says when it lapses", () => {
  const email = clarificationEmail({ title: "Serum <launch>", company: "Glow Lab", round: 1, expiresAt: "2026-12-21T12:00:00.000Z", replyTo: "jobs@ugc.community",
    updateUrl: "https://ugc.community/post-job?from=abc",
    questions: [{ field: "videos", message: "What will creators make?" }, { field: "general", message: "Is this a real campaign & not a roster?" }] });
  assert.equal(email.subject, 'Changes needed before we can publish "Serum <launch>"');
  assert.match(email.html, /Serum &lt;launch&gt; at Glow Lab/);
  assert.match(email.html, /Videos<\/strong><br>What will creators make\?/);
  assert.match(email.html, /About your listing<\/strong><br>Is this a real campaign &amp; not a roster\?/);
  assert.match(email.html, /<a href="https:\/\/ugc\.community\/post-job\?from=abc"[^>]*>Update your listing<\/a>/);
  assert.match(email.html, /December 21, 2026/);
  assert.match(email.html, /You received this because you submitted this listing on ugc\.community/);
  assert.doesNotMatch(email.html, /gradient|unsubscribe/i);
  assert.match(email.text, /Update your listing \(https:\/\/ugc\.community\/post-job\?from=abc\)/);
});
