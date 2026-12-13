import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { rejectionEmail, sendDueRejectionEmails, type RejectionMessage } from "./rejection-email";
import { applyAgentDecision } from "./agent-review";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const DAY = 86400_000;
const future = new Date(Date.now() + 30 * DAY).toISOString();
const options = { replyTo: "jobs@ugc.community", origin: "https://ugc.community" };
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

let counter = 0;
async function submit(email = "brand@example.com") {
  counter++;
  return submitDirectJob(db, {
    contactEmail: email, company: `Rejected Brand ${counter}`, title: `Rejected role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: future,
  }, { id: `rejected-brand-${counter}`, email });
}
const row = async (id: string) => {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  return job;
};
async function review(id: string, action: "publish" | "reject", rejectionReason?: string) {
  const job = await row(id);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action, company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
    campaignKey: `rejected-campaign-${id}`, notes: "private: no public trace of the employer", verified: true, rejectionReason });
}
const mine = (messages: RejectionMessage[], id: string) => messages.filter(message => message.headers["X-Listing-ID"] === id);
async function sweep() {
  const sent: RejectionMessage[] = [];
  await sendDueRejectionEmails(db, async message => { sent.push(message); }, options);
  return sent;
}

test("the rejection email quotes the reviewer's reason, escapes it and links the resubmit form", () => {
  const email = rejectionEmail({ jobId: "job-1", title: "Videos <for> us", company: "Acme", reason: "We open <b>at</b> launch.\n\nResubmit then.", paid: false, origin: "https://ugc.community", replyTo: "jobs@ugc.community" });
  assert.equal(email.subject, "Your listing wasn’t approved: “Videos <for> us”");
  assert.match(email.html, /Videos &lt;for&gt; us/);
  assert.match(email.html, /From our reviewer/);
  assert.match(email.html, /We open &lt;b&gt;at&lt;\/b&gt; launch\./);
  assert.match(email.html, /https:\/\/ugc\.community\/post-job\?from=job-1&amp;utm_source=email/);
  assert.match(email.html, /Replies go to jobs@ugc\.community/);
  assert.doesNotMatch(email.html, /refunded|Boost|unsubscribe/i);
  assert.match(email.text, /Resubmit then\./);
});

test("without a reason it states the listing rules; a paid listing is told about its refund", () => {
  const email = rejectionEmail({ jobId: "job-2", title: "Role", company: "Acme", reason: "  ", paid: true, origin: "https://ugc.community", replyTo: "jobs@ugc.community" });
  assert.doesNotMatch(email.html, /From our reviewer/);
  assert.match(email.html, /pay, deliverables, eligibility and usage rights/);
  assert.match(email.html, /refunded in full/);
});

test("a rejected listing gets one email with its reason; the private notes never go out", async () => {
  const rejected = await submit("rejected@example.com"), pending = await submit("pending@example.com"), published = await submit("published@example.com");
  await review(rejected, "reject", "Your program hasn't launched yet. Post again once it has.");
  await review(published, "publish");
  const sent = await sweep();
  assert.equal(mine(sent, rejected).length, 1);
  const [message] = mine(sent, rejected);
  assert.equal(message.to, "rejected@example.com");
  assert.equal(message.replyTo, "jobs@ugc.community");
  assert.match(message.html, /hasn&#39;t launched yet/);
  assert.doesNotMatch(message.html + message.text, /no public trace/);
  assert.equal(mine(sent, pending).length + mine(sent, published).length, 0);
  assert.equal(mine(await sweep(), rejected).length, 0);
  assert.equal((await row(rejected)).rejection_reason, "Your program hasn't launched yet. Post again once it has.");
});

test("rejecting again updates the reason without a second email; a new rejection after publishing sends again", async () => {
  const id = await submit();
  await review(id, "reject", "First reason");
  assert.equal(mine(await sweep(), id).length, 1);
  await review(id, "reject", "Second reason");
  assert.equal((await row(id)).rejection_reason, "Second reason");
  assert.equal(mine(await sweep(), id).length, 0);
  await review(id, "publish");
  await review(id, "reject", "Third reason");
  const sent = mine(await sweep(), id);
  assert.equal(sent.length, 1);
  assert.match(sent[0].html, /Third reason/);
});

test("a failed send is released and retried; a stale rejection gets none", async () => {
  const id = await submit(), stale = await submit();
  await review(id, "reject");
  await review(stale, "reject");
  await db.prepare("UPDATE board_jobs SET rejected_at=? WHERE id=?").bind(new Date(Date.now() - 3 * DAY).toISOString(), stale).run();
  const result = await sendDueRejectionEmails(db, async message => { if (message.headers["X-Listing-ID"] === id) throw new Error("provider down"); }, options);
  assert.ok(result.failed >= 1);
  const sent = await sweep();
  assert.equal(mine(sent, id).length, 1);
  assert.equal(mine(sent, stale).length, 0);
});

test("the review agent's rejection carries its reason to the brand", async () => {
  const id = await submit("agent@example.com"), job = await row(id);
  await applyAgentDecision(db, {
    review: { id, expectedUpdatedAt: job.updated_at, action: "reject", company: job.company, title: job.title, description: job.description,
      compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
      eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
      campaignKey: "", notes: "Pre-launch", verified: false, rejectionReason: "Pre-launch: resubmit at launch." },
    checkedAt: new Date().toISOString(), evidence: [],
  });
  const sent = mine(await sweep(), id);
  assert.equal(sent.length, 1);
  assert.match(sent[0].html, /resubmit at launch/);
});
