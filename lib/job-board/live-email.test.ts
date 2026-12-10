import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import type { BoardJob } from "./model";
import { reviewJob, submitDirectJob } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";
import { liveEmail, sendDueLiveEmails, type LiveMessage } from "./live-email";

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
    contactEmail: email, company: `Live Brand ${counter}`, title: `Live role ${counter}`, description: "Make a product video",
    compensationType: "cash", compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US",
    usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply", applicationEmail: "", closingAt: future,
  }, { id: `live-brand-${counter}`, email });
}
async function publish(id: string) {
  const job = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
  assert.ok(job);
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
    campaignKey: `live-campaign-${id}`, notes: "", verified: true });
}
const mine = (messages: LiveMessage[], id: string) => messages.filter(message => message.headers["X-Listing-ID"] === id);

test("the live email links the listing, names the closing date and says where replies go", () => {
  const email = liveEmail({ jobId: "job-1", title: "Videos <for> us", company: "Acme", closingAt: "2027-02-08T23:59:59.000Z", origin: "https://ugc.community", replyTo: "jobs@ugc.community" });
  assert.equal(email.subject, "Your listing is live: “Videos <for> us”");
  assert.match(email.html, /https:\/\/ugc\.community\/jobs\/job-1\?utm_source=email/);
  assert.match(email.html, /Videos &lt;for&gt; us/);
  assert.match(email.html, /February 8, 2027/);
  assert.match(email.html, /Replies go to jobs@ugc\.community/);
  assert.doesNotMatch(email.html, /Boost|unsubscribe/i);
  assert.match(email.text, /Your listing is live/);
});

test("a published listing gets the live email once; pending listings get none", async () => {
  const live = await submit("live@example.com"), pending = await submit("pending@example.com");
  await publish(live);
  const sent: LiveMessage[] = [];
  await sendDueLiveEmails(db, async message => { sent.push(message); }, options);
  assert.equal(mine(sent, live).length, 1);
  assert.equal(mine(sent, live)[0].to, "live@example.com");
  assert.equal(mine(sent, live)[0].replyTo, "jobs@ugc.community");
  assert.equal(mine(sent, pending).length, 0);
  const again: LiveMessage[] = [];
  await sendDueLiveEmails(db, async message => { again.push(message); }, options);
  assert.equal(mine(again, live).length, 0);
});

test("a failed send is released and retried on the next run", async () => {
  const id = await submit();
  await publish(id);
  const result = await sendDueLiveEmails(db, async message => { if (message.headers["X-Listing-ID"] === id) throw new Error("provider down"); }, options);
  assert.ok(result.failed >= 1);
  const sent: LiveMessage[] = [];
  await sendDueLiveEmails(db, async message => { sent.push(message); }, options);
  assert.equal(mine(sent, id).length, 1);
});

test("a listing published before the window or already closed gets none", async () => {
  const stale = await submit(), closed = await submit();
  await publish(stale);
  await publish(closed);
  await db.prepare("UPDATE board_jobs SET published_at=? WHERE id=?").bind(new Date(Date.now() - 3 * DAY).toISOString(), stale).run();
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(new Date(Date.now() - DAY).toISOString(), closed).run();
  const sent: LiveMessage[] = [];
  await sendDueLiveEmails(db, async message => { sent.push(message); }, options);
  assert.equal(mine(sent, stale).length + mine(sent, closed).length, 0);
});
