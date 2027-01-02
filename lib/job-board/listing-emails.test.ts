import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { EmailDeliveryError, type NativeEmail } from "../email/delivery";
import { agentReviewQueue } from "./agent-review";
import { isActiveAccount, revokeAccountAccess } from "./active-account";
import { releaseHeldApprovals, requeueStaleHolds } from "./held-approvals";
import { confirmCode, confirmLink, domainTakesMail, isConfirmed, linkToken, pendingEmails, sendConfirmation, sendDueConfirmations, unconfirmedEmails } from "./listing-emails";
import { ClarifyError } from "./clarifications";
import { reviewErrorResponse } from "./review-response";
import { reviewJob, type ReviewInput } from "./store";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const secret = "test-secret", MINUTE = 60_000, OWNER = "owner@brand.example", OTHER = "casting@brand.example";
let mail: NativeEmail[] = [];
const send = async (message: NativeEmail) => { mail.push(message); return "id"; };
const codeIn = (message: NativeEmail) => /^(\d{6}) /.exec(message.subject)![1];
const later = (ms: number) => new Date(Date.now() + ms);
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
beforeEach(async () => {
  mail = [];
  for (const table of ["board_held_approvals", "board_email_confirmations", "board_job_tags", "board_jobs", "users"]) await db.prepare(`DELETE FROM ${table}`).run();
  await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ('owner', 'Owner', ?, 1, 0, 0)").bind(OWNER).run();
});
async function listing(id: string, options: { contact?: string; application?: string | null; status?: string; editOf?: string; owner?: string } = {}) {
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, eligibility, usage_rights, application_url,
      submitter_email, application_email, submitter_user_id, edit_of, closing_at, created_at, updated_at, published_at) VALUES (?, ?, 'Brand', 'Launch', 'Make a video', 'cash', '$100', 100, 'One video', 'US', 'Organic', '', ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, options.status ?? "pending_review", options.contact ?? OWNER, options.application ?? null, options.owner ?? "owner", options.editOf ?? null, later(30 * 86400_000).toISOString(), now, now, options.status === "published" ? now : null).run();
}
const read = (id: string) => db.prepare("SELECT status, updated_at, application_email FROM board_jobs WHERE id=?").bind(id).first<{ status: string; updated_at: string; application_email: string | null }>();
async function approve(id: string, extra: Partial<ReviewInput> = {}) {
  const job = (await read(id))!;
  return reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: "Brand", title: "Launch", description: "Make a video", compensationType: "cash", compensationText: "$100", cashAmount: 100,
    deliverables: "One video", eligibility: "US", usageRights: "Organic", applicationUrl: "", applicationEmail: job.application_email ?? "", closingAt: later(30 * 86400_000).toISOString(), campaignKey: `campaign-${id}`, notes: "", verified: true, ...extra });
}
const release = async () => { const finished: string[] = []; const live = await releaseHeldApprovals(db, "owner", async (_db, review) => { finished.push(review.id); }); return { live, finished }; };

test("the verified account email needs nothing; other addresses and unverified accounts do", async () => {
  await listing("own", { contact: OWNER.toUpperCase(), application: OWNER });
  await listing("other", { application: OTHER });
  await listing("orphan", { application: OTHER, owner: "nobody" });
  assert.deepEqual((await unconfirmedEmails(db, "own")).emails, []);
  assert.deepEqual((await unconfirmedEmails(db, "other")).emails, [OTHER]);
  assert.deepEqual((await unconfirmedEmails(db, "orphan")).emails, []);
  assert.deepEqual(await pendingEmails(db, "owner"), [OTHER]);
  await db.prepare("UPDATE users SET email_verified=0").run();
  assert.deepEqual((await unconfirmedEmails(db, "own")).emails, [OWNER]);
});

test("a code confirms the address for that account only, and expires", async () => {
  await sendConfirmation(db, send, { userId: "owner", email: ` ${OTHER.toUpperCase()} `, secret });
  assert.equal(mail[0].to, OTHER);
  const code = codeIn(mail[0]);
  await assert.rejects(() => confirmCode(db, { userId: "someone", email: OTHER, code, secret }), /expired/);
  await assert.rejects(() => confirmCode(db, { userId: "owner", email: OTHER, code, secret }, later(31 * MINUTE)), /expired/);
  await confirmCode(db, { userId: "owner", email: OTHER, code: `${code.slice(0, 3)} ${code.slice(3)}`, secret });
  assert.equal(await isConfirmed(db, "owner", OTHER), true);
  assert.equal(await isConfirmed(db, "someone", OTHER), false);
  assert.deepEqual(await sendConfirmation(db, send, { userId: "owner", email: OTHER, secret }), { confirmed: true });
  assert.equal(mail.length, 1);
});

test("guessing stops after five tries, even with the right code", async () => {
  await sendConfirmation(db, send, { userId: "owner", email: OTHER, secret });
  const code = codeIn(mail[0]), wrong = code === "000000" ? "000001" : "000000";
  for (let i = 0; i < 5; i++) await assert.rejects(() => confirmCode(db, { userId: "owner", email: OTHER, code: wrong, secret }), /isn’t right/);
  await assert.rejects(() => confirmCode(db, { userId: "owner", email: OTHER, code, secret }), /expired/);
});

test("one email a minute, five a day to an address across accounts", async () => {
  const both = await Promise.allSettled([1, 2].map(() => sendConfirmation(db, send, { userId: "owner", email: OTHER, secret })));
  assert.equal(both.filter(result => result.status === "fulfilled").length, 1);
  for (let i = 1; i < 4; i++) await sendConfirmation(db, send, { userId: "owner", email: OTHER, secret }, later(i * 2 * MINUTE));
  await sendConfirmation(db, send, { userId: "second", email: OTHER, secret }, later(20 * MINUTE));
  await assert.rejects(() => sendConfirmation(db, send, { userId: "third", email: OTHER, secret }, later(30 * MINUTE)), /today/);
  assert.equal(mail.length, 5);
  await sendConfirmation(db, send, { userId: "third", email: OTHER, secret }, later(26 * 60 * MINUTE));
});

test("the emailed link confirms without a sign-in, and only if we signed it", async () => {
  await sendConfirmation(db, send, { userId: "owner", email: OTHER, secret });
  const token = new URL(/https:\/\/ugc\.community\/email\/confirm-listing-email\?token=[^)\s"]+/.exec(String(mail[0].text))![0]).searchParams.get("token")!;
  for (const bad of [null, "", "nonsense", "a.b", `${token}x`, await linkToken("another-secret", "owner", OTHER)]) assert.equal(await confirmLink(db, secret, bad), null);
  // Signed, but we never emailed this address.
  assert.equal(await confirmLink(db, secret, await linkToken(secret, "owner", "never@sent.example")), null);
  assert.equal(await isConfirmed(db, "owner", OTHER), false);
  assert.deepEqual(await confirmLink(db, secret, token), { userId: "owner", email: OTHER });
  assert.equal(await isConfirmed(db, "owner", OTHER), true);
});

test("an approval waits for the address and applies itself once, on confirmation", async () => {
  await listing("job", { application: OTHER });
  await assert.rejects(() => approve("job"), /^Error: Listing approved, but not live yet.*casting@brand\.example/);
  const answer = reviewErrorResponse(await approve("job").catch(error => error), ClarifyError);
  assert.equal(answer.status, 202, "the reviewer sees a saved approval, not a failure");
  assert.deepEqual(await answer.json(), { success: true, status: "held", waitingOn: [OTHER] });
  assert.equal((await read("job"))?.status, "pending_review");
  assert.equal((await agentReviewQueue(db)).jobs.length, 0, "the review agent doesn't see it again");
  assert.deepEqual(await release(), { live: [], finished: [] });
  await sendConfirmation(db, send, { userId: "owner", email: OTHER, secret });
  await confirmCode(db, { userId: "owner", email: OTHER, code: codeIn(mail[0]), secret });
  const results = await Promise.all([release(), release()]);
  assert.deepEqual(results.flatMap(result => result.finished), ["job"]);
  assert.equal((await read("job"))?.status, "published");
});

test("a listing changed after its approval goes back to the queue instead of going live", async () => {
  await listing("job", { application: OTHER });
  await assert.rejects(() => approve("job"), /not live yet/);
  await db.prepare("UPDATE board_jobs SET title='Something else', updated_at='2030-01-01T00:00:00.000Z' WHERE id='job'").run();
  await db.prepare("INSERT INTO board_email_confirmations (user_id, email, sent_at, day_started_at, confirmed_at) VALUES ('owner', ?, '2026-01-01', '2026-01-01', '2026-01-01')").bind(OTHER).run();
  assert.deepEqual((await release()).live, []);
  assert.equal((await read("job"))?.status, "pending_review");
  assert.equal((await agentReviewQueue(db)).jobs.length, 1);
});

test("a hold whose address became fine another way is requeued", async () => {
  await listing("job", { contact: OTHER, application: OTHER });
  await assert.rejects(() => approve("job"), /not live yet/);
  assert.equal(await requeueStaleHolds(db, later(20 * MINUTE)), 0);
  await db.prepare("UPDATE users SET email=?").bind(OTHER).run();
  assert.equal(await requeueStaleHolds(db, later(20 * MINUTE)), 1);
  assert.equal((await agentReviewQueue(db)).jobs.length, 1);
});

for (const status of ["suspended", "banned"]) {
  test(`a held approval of a ${status} account is not applied when its address is confirmed`, async () => {
    await listing("job", { application: OTHER });
    await assert.rejects(() => approve("job"), /not live yet/);
    await db.prepare("UPDATE users SET status=? WHERE id='owner'").bind(status).run();
    await sendConfirmation(db, send, { userId: "owner", email: OTHER, secret });
    await confirmCode(db, { userId: "owner", email: OTHER, code: codeIn(mail[0]), secret });
    assert.deepEqual(await release(), { live: [], finished: [] });
    assert.equal((await read("job"))?.status, "pending_review");
    assert.equal(await requeueStaleHolds(db, later(20 * MINUTE)), 1, "the hold is dropped so the listing is reviewed again");
    assert.equal((await agentReviewQueue(db)).jobs.length, 1);
  });
}

test("only active accounts count as active, and revoking removes sessions and held approvals", async () => {
  assert.equal(await isActiveAccount(db, "owner"), true);
  assert.equal(await isActiveAccount(db, "missing"), false);
  for (const status of ["suspended", "banned"]) {
    await db.prepare("UPDATE users SET status=? WHERE id='owner'").bind(status).run();
    assert.equal(await isActiveAccount(db, "owner"), false);
  }
  await listing("job", { application: OTHER });
  await assert.rejects(() => approve("job"), /not live yet/);
  await db.prepare("INSERT INTO sessions (id, expires_at, token, created_at, updated_at, user_id) VALUES ('s', 9e15, 't', 0, 0, 'owner')").run();
  await revokeAccountAccess(db, "owner");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM sessions").first<{ n: number }>())?.n, 0);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM board_held_approvals").first<{ n: number }>())?.n, 0);
});

test("live listings, reviewer-typed addresses, rejections and unchanged edits aren't held", async () => {
  await listing("live", { application: OTHER, status: "published" });
  await approve("live");
  await listing("typed", { application: OTHER });
  await approve("typed", { applicationEmail: "reviewer@brand.example" });
  assert.equal((await read("typed"))?.status, "published");
  await listing("reject", { application: OTHER });
  await approve("reject", { action: "reject" });
  assert.equal((await read("reject"))?.status, "rejected");
  await listing("same", { application: OTHER, editOf: "live" });
  await approve("same");
  await listing("moved", { application: "new@brand.example", editOf: "live" });
  await assert.rejects(() => approve("moved"), /new@brand\.example/);
  assert.equal((await read("live"))?.application_email, OTHER, "the live listing keeps its address");
});

test("the sweep sends one code, then tells the poster once at the account email", async () => {
  await listing("job", { application: OTHER }); await listing("twin", { application: OTHER }); await listing("own");
  const sweep = (ms: number) => sendDueConfirmations(db, send, { secret }, later(ms));
  assert.deepEqual(await sweep(0), { sent: 1, reminded: 0, failed: 0 });
  assert.deepEqual(await sweep(10 * MINUTE), { sent: 0, reminded: 0, failed: 0 });
  assert.deepEqual(await sweep(200 * MINUTE), { sent: 0, reminded: 1, failed: 0 });
  assert.deepEqual(await sweep(400 * MINUTE), { sent: 0, reminded: 0, failed: 0 });
  assert.deepEqual(mail.map(message => message.to), [OTHER, OWNER]);
  assert.match(String(mail[1].text), /post-job\?edit=(job|twin)/);
});

test("a refused send is tried again, a suppressed address isn't but still reaches the poster", async () => {
  await listing("job", { application: OTHER });
  const failing = (code: string) => async (message: NativeEmail) => { if (message.to === OTHER) throw new EmailDeliveryError(code); return send(message); };
  assert.equal((await sendDueConfirmations(db, failing("E_RATE_LIMIT_EXCEEDED"), { secret })).failed, 1);
  assert.equal((await sendDueConfirmations(db, failing("E_RECIPIENT_SUPPRESSED"), { secret }, later(10 * MINUTE))).failed, 1);
  assert.deepEqual(await sendDueConfirmations(db, failing("E_RECIPIENT_SUPPRESSED"), { secret }, later(20 * MINUTE)), { sent: 0, reminded: 0, failed: 0 });
  assert.equal((await sendDueConfirmations(db, failing("E_RECIPIENT_SUPPRESSED"), { secret }, later(300 * MINUTE))).reminded, 1);
  assert.equal(mail[0].to, OWNER);
});

test("the domain check catches domains without mail and lets a failed lookup pass", async () => {
  const dns = (records: Record<string, { type: number; data: string }[]>, Status = 0) => (async (url: string) => Response.json({ Status, Answer: records[new URL(url).searchParams.get("type")!] })) as unknown as typeof fetch;
  assert.equal(await domainTakesMail("a@ok.example", dns({ MX: [{ type: 15, data: "5 mx.ok.example." }] })), true);
  assert.equal(await domainTakesMail("a@null.example", dns({ MX: [{ type: 15, data: "0 ." }], A: [{ type: 1, data: "192.0.2.1" }] })), false);
  assert.equal(await domainTakesMail("a@bare.example", dns({ A: [{ type: 1, data: "192.0.2.1" }] })), true);
  assert.equal(await domainTakesMail("a@gmial.con", dns({}, 3)), false);
  assert.equal(await domainTakesMail("a@broken.example", dns({}, 2)), true);
  assert.equal(await domainTakesMail("a@down.example", (async () => { throw new Error("offline"); }) as unknown as typeof fetch), true);
});
