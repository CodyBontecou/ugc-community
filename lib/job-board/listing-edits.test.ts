import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { postingReport } from "../analytics/postings";
import { agentReviewQueue } from "./agent-review";
import { clarificationEmail, expireNeedsChanges, sendPendingClarifications, type ClarificationMessage } from "./clarifications";
import { posterSummary } from "./dashboard-role";
import { featurableJob } from "./featured";
import { structuredInput } from "./fixtures/structured-submission";
import { closeListingEarly, editDraft, extendListing } from "./listing-actions";
import { changesByEdit, editedListing, openEdit } from "./listing-edits";
import { sendDueEditLiveEmails, sendDueLiveEmails, type LiveMessage } from "./live-email";
import { liveReviewInput } from "./live-review";
import type { BoardJob } from "./model";
import { sendDueRejectionEmails, type RejectionMessage } from "./rejection-email";
import { listBoardJobs } from "./search";
import { jobTags, reviewJob, submitStructuredJob, SubmissionError } from "./store";
import { structuredSubmissionSchema } from "./structured";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const options = { replyTo: "jobs@ugc.community", origin: "https://ugc.community" };
const parse = (overrides: Record<string, unknown> = {}) => structuredSubmissionSchema.parse(structuredInput(overrides));
const read = async (id: string) => (await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>())!;
/** One-tap review, as the live terminal sends it. */
const review = async (id: string, action: "publish" | "reject" | "clarify", extra: Record<string, unknown> = {}) => {
  const job = await read(id);
  return reviewJob(db, liveReviewInput(job, { id, expectedUpdatedAt: job.updated_at, action, ...extra }, "admin:test"));
};
let n = 0;
async function live(overrides: Record<string, unknown> = {}) {
  const user = { id: `edit-brand-${++n}`, email: `edit${n}@glowlab.com` };
  const id = await submitStructuredJob(db, parse({ title: `Serum videos ${n}`, ...overrides }), user, async () => "ok");
  await review(id, "publish");
  return { user, id };
}
const edit = (id: string, user: { id: string; email: string }, overrides: Record<string, unknown>) =>
  submitStructuredJob(db, parse(overrides), user, async () => "ok", undefined, undefined, id);

test("an edit waits for review while the live listing stays as it was", async () => {
  const { id, user } = await live();
  const before = await read(id);
  const editId = await edit(id, user, { title: "Serum videos, new pay" });
  assert.notEqual(editId, id);
  assert.deepEqual(await read(id), before, "the live row is untouched");
  const row = await read(editId);
  assert.equal(row.status, "pending_review");
  assert.equal(row.edit_of, id);
  const feed = (await listBoardJobs(db, { q: "", pay: "", page: 1 })).jobs.map(job => job.id);
  assert.ok(feed.includes(id) && !feed.includes(editId), "only the live version is public");
  assert.equal((await posterSummary(db, user.id)).total, 1, "the brand sees one listing");
  const report = await postingReport(db, user.id);
  assert.equal(report.totalJobs, 1);
  assert.equal(report.jobs[0].editStatus, "pending_review");
  await assert.rejects(postingReport(db, user.id, { jobId: editId }), /not found/);
  await assert.rejects(featurableJob(db, editId, user.id), /not found/, "an edit can't be paid for");
  assert.equal(await editedListing(db, editId, user.id), id);
});

test("approving copies the edit onto the listing and keeps its identity, applications and paid time", async () => {
  const { id, user } = await live();
  await db.prepare("UPDATE board_jobs SET featured_paid_at='2026-12-01T00:00:00.000Z', featured_until='2099-01-01T00:00:00.000Z' WHERE id=?").bind(id).run();
  const before = await read(id);
  const editId = await edit(id, user, { title: "Changed title", niches: ["tech"] });
  const changes = (await changesByEdit(db, [await read(editId)])).get(editId)!.changes;
  assert.ok(changes.some(change => change.field === "title" && change.to === "Changed title"));
  assert.ok(changes.some(change => change.field === "tags"));
  await review(editId, "publish");
  const now = await read(id), done = await read(editId);
  assert.equal(now.title, "Changed title");
  assert.equal(now.status, "published");
  for (const field of ["id", "campaign_key", "published_at", "created_at", "featured_until"] as const) assert.equal(now[field], before[field], field);
  assert.notEqual(now.updated_at, before.updated_at);
  assert.ok((await jobTags(db, id)).includes("tech"));
  assert.equal(done.status, "closed");
  assert.ok(done.edit_applied_at);
  assert.equal(done.published_at, null, "the edit row itself is never published");
  assert.equal(await openEdit(db, id), null);
  assert.equal((await postingReport(db, user.id)).jobs[0].editStatus, null);
  await assert.rejects(review(editId, "publish"), /already decided/);

  const sent: LiveMessage[] = [];
  await sendDueLiveEmails(db, async message => { sent.push(message); }, options);
  const first = sent.filter(message => message.headers["X-Listing-ID"] === id).length;
  await sendDueEditLiveEmails(db, async message => { sent.push(message); }, options);
  await sendDueEditLiveEmails(db, async message => { sent.push(message); }, options);
  const mine = sent.filter(message => message.headers["X-Listing-ID"] === id);
  assert.equal(mine.length, first + 1, "one email per approved edit");
  assert.match(mine.at(-1)!.subject, /^Your changes are live/);
  assert.match(mine.at(-1)!.html, new RegExp(`/post-job\\?edit=${id}`));
});

test("only the owner can edit, only a live listing, and only when something changed", async () => {
  const { id, user } = await live();
  await assert.rejects(edit(id, { id: "someone-else", email: "x@example.com" }, { title: "Hijacked" }), SubmissionError);
  assert.equal(await editDraft(db, id, "someone-else"), null);
  await assert.rejects(edit(id, user, { title: (await read(id)).title, closingAt: (await read(id)).closing_at }), /Nothing has changed/);
  await db.prepare("UPDATE board_jobs SET closing_at='2020-01-01T00:00:00.000Z' WHERE id=?").bind(id).run();
  assert.equal(await editDraft(db, id, user.id), null);
  await assert.rejects(edit(id, user, { title: "Too late" }), /Only a live listing/);
});

test("editing again updates the waiting edit, and the form opens on it", async () => {
  const { id, user } = await live();
  const draft = await editDraft(db, id, user.id);
  assert.equal(draft?.openEditId, null);
  assert.ok(draft?.fields.some(([name]) => name === "niches"), "niches are filled in");
  assert.deepEqual(draft?.fields.filter(([name]) => name === "closingDate"), [["closingDate", (await read(id)).closing_at!.slice(0, 10)]]);
  const first = await edit(id, user, { title: "First try" }), second = await edit(id, user, { title: "Second try" });
  assert.equal(second, first);
  const again = await editDraft(db, id, user.id);
  assert.equal(again?.openEditId, first);
  assert.equal(again?.fields.find(([name]) => name === "title")?.[1], "Second try");
});

test("a reviewer who looked at an older version of the edit is refused", async () => {
  const { id, user } = await live();
  const editId = await edit(id, user, { title: "Version one" }), seen = await read(editId);
  await db.prepare("UPDATE board_jobs SET title='Version two', updated_at='2099-01-01T00:00:00.000Z' WHERE id=?").bind(editId).run();
  await assert.rejects(reviewJob(db, liveReviewInput(seen, { id: editId, expectedUpdatedAt: seen.updated_at, action: "publish" }, "admin:test")), /changed/);
  assert.notEqual((await read(id)).title, "Version one");
});

test("rejecting keeps the live listing and tells the brand why", async () => {
  const { id, user } = await live();
  const before = await read(id), editId = await edit(id, user, { title: "Worse pay" });
  await review(editId, "reject", { rejectionReason: "The new link doesn't work." });
  assert.deepEqual(await read(id), before);
  const job = (await postingReport(db, user.id)).jobs[0];
  assert.equal(job.editStatus, "rejected");
  assert.equal(job.editRejectionReason, "The new link doesn't work.");
  const sent: RejectionMessage[] = [];
  await sendDueRejectionEmails(db, async message => { sent.push(message); }, options);
  const mail = sent.find(message => message.headers["X-Listing-ID"] === editId)!;
  assert.match(mail.subject, /^Your changes weren’t approved/);
  assert.match(mail.html, /still up as it was/);
  assert.match(mail.html, new RegExp(`/post-job\\?edit=${id}`));
  assert.notEqual(await edit(id, user, { title: "Fixed" }), editId, "a new try is a new edit");
});

test("questions about an edit go to the brand, are answered in the edit form, and lapse without touching the listing", async () => {
  const { id, user } = await live();
  const editId = await edit(id, user, { title: "Unclear" });
  await review(editId, "clarify", { questions: [{ field: "payNotes", message: "Is the base pay gone?" }] });
  const sent: ClarificationMessage[] = [];
  await sendPendingClarifications(db, async message => { sent.push(message); });
  const mail = sent.find(message => message.to === "edit@glowlab.com" || message.html.includes("Unclear"))!;
  assert.match(mail.html, new RegExp(`/post-job\\?edit=${id}`));
  assert.match(mail.html, /stays up as it was/);
  assert.ok((await postingReport(db, user.id)).jobs[0].editQuestions?.includes("base pay"));
  assert.equal(await edit(id, user, { title: "Clear now" }), editId);
  assert.equal((await read(editId)).status, "pending_review");
  await db.prepare("UPDATE board_job_clarifications SET created_at='2026-01-01T00:00:00.000Z' WHERE job_id=?").bind(editId).run();
  await review(editId, "clarify", { questions: [{ field: "general", message: "One more thing?" }] });
  await expireNeedsChanges(db, "2099-01-01T00:00:00.000Z");
  assert.equal((await read(editId)).status, "closed");
  assert.equal((await read(id)).status, "published");
  assert.match(clarificationEmail({ title: "T", company: "C", questions: [], round: 1, expiresAt: "2027-01-01T00:00:00.000Z", updateUrl: "u", replyTo: "r" }).subject, /before we can publish/);
});

test("closing the listing ends its waiting edit; extending it carries over", async () => {
  const { id, user } = await live();
  const now = new Date().toISOString();
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(new Date(Date.now() + 5 * 86400_000).toISOString(), id).run();
  const editId = await edit(id, user, { title: "Pending", closingAt: new Date(Date.now() + 5 * 86400_000).toISOString() });
  const { closingAt } = await extendListing(db, id, user.id, now);
  assert.equal((await read(editId)).closing_at, closingAt);
  await closeListingEarly(db, id, user.id);
  assert.equal((await read(editId)).status, "closed");
  assert.equal(await openEdit(db, id), null);
});

test("an edit can't revive a listing that a reviewer took down, and taking it down ends the edit", async () => {
  const { id, user } = await live();
  const editId = await edit(id, user, { title: "Pending" });
  await db.prepare("UPDATE board_jobs SET status='pending_review' WHERE id=?").bind(id).run();
  await assert.rejects(review(editId, "publish"), /no longer live/);
  await review(id, "reject");
  assert.equal((await read(editId)).status, "closed");
});

test("the review agent gets the edit with what changed and the listing's campaign, and no owner ids", async () => {
  const { id, user } = await live();
  const editId = await edit(id, user, { title: "For the agent" });
  const { jobs } = await agentReviewQueue(db);
  const row = jobs.find(job => job.id === editId) as Record<string, unknown> & { edit: { of: string; changes: { field: string }[] } };
  assert.equal(row.edit.of, id);
  assert.ok(row.edit.changes.some(change => change.field === "title"));
  assert.equal(row.campaign_key, (await read(id)).campaign_key);
  assert.equal(JSON.stringify(row).includes(user.email), false);
  assert.equal("edit" in jobs.find(job => job.id === id)!, false);
});
