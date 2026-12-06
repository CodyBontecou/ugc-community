import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { accountLists, confirm, normalizeEmail, recordUnsubscribeReason, releaseConfirmation, resubscribe, setAccountList, subscribe, subscriberByToken, unsubscribe } from "./store";
import { currentEdition, sendDigestBatch, type DigestSend } from "./digest";
import { confirmationEmail, digestEmail, digestSubject, unsubscribeHeaders } from "./emails";
import { propertiesSchema, SERVER_EVENTS } from "../analytics/model";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => { await db.batch([db.prepare("DELETE FROM email_sends"), db.prepare("DELETE FROM email_subscribers"), db.prepare("DELETE FROM board_jobs")]); });
after(async () => { await mf.dispose(); });

// Monday Dec 7 2026, 15:00 UTC: inside the send window, which opens at 14:00.
const MONDAY = new Date("2026-12-07T15:00:00.000Z");
const at = (iso: string) => new Date(iso);

test("addresses are trimmed, lower-cased and validated", () => {
  assert.equal(normalizeEmail("  Maya@Example.COM "), "maya@example.com");
  assert.equal(normalizeEmail("maya@example"), null);
  assert.equal(normalizeEmail(42), null);
  assert.equal(normalizeEmail(`${"a".repeat(250)}@x.co`), null);
});

test("double opt-in: pending until the link is opened, and opening it twice is fine", async () => {
  const result = await subscribe(db, { email: "maya@example.com", list: "jobs", source: "feed" }, at("2026-12-05T10:00:00Z"));
  assert.equal(result.kind, "pending");
  if (result.kind !== "pending") return;
  assert.equal(result.subscriber.status, "pending");
  assert.notEqual(result.subscriber.confirm_token_hash, result.confirmToken, "only a hash of the link token is stored");
  assert.equal(await confirm(db, "not-a-real-token-at-all-xx", at("2026-12-05T10:01:00Z")), null);
  const confirmed = await confirm(db, result.confirmToken, at("2026-12-05T10:05:00Z"));
  assert.equal(confirmed?.status, "subscribed");
  assert.equal((await confirm(db, result.confirmToken, at("2026-12-05T11:00:00Z")))?.status, "subscribed", "a second click still works");
  const again = await subscribe(db, { email: "MAYA@example.com", list: "jobs", source: "job" }, at("2026-12-06T10:00:00Z"));
  assert.equal(again.kind, "already");
});

test("a confirmation link expires after 7 days, and a newer link replaces it", async () => {
  const first = await subscribe(db, { email: "old@example.com", list: "jobs", source: "feed" }, at("2026-12-01T10:00:00Z"));
  assert.equal(first.kind, "pending");
  assert.equal(await confirm(db, first.kind === "pending" ? first.confirmToken : "", at("2026-12-08T10:00:01Z")), null);
  const second = await subscribe(db, { email: "old@example.com", list: "jobs", source: "feed" }, at("2026-12-08T10:00:01Z"));
  assert.equal(second.kind, "pending");
  assert.equal(await confirm(db, first.kind === "pending" ? first.confirmToken : "", at("2026-12-08T10:01:00Z")), null, "the old link no longer works");
  assert.equal((await confirm(db, second.kind === "pending" ? second.confirmToken : "", at("2026-12-08T10:01:00Z")))?.status, "subscribed");
});

test("the form can't flood an inbox: one confirmation a minute, three a day", async () => {
  const email = "target@example.com", sub = (iso: string) => subscribe(db, { email, list: "jobs", source: "feed" }, at(iso));
  assert.equal((await sub("2026-12-05T10:00:00Z")).kind, "pending");
  assert.equal((await sub("2026-12-05T10:00:30Z")).kind, "limited");
  assert.equal((await sub("2026-12-05T10:02:00Z")).kind, "pending");
  assert.equal((await sub("2026-12-05T10:04:00Z")).kind, "pending");
  assert.equal((await sub("2026-12-05T12:00:00Z")).kind, "limited", "fourth in 24 hours");
  assert.equal((await sub("2026-12-06T10:00:01Z")).kind, "pending", "a new day");
});

test("a confirmation that failed to send doesn't count, and its link is dropped", async () => {
  const email = "flaky@example.com", sub = (iso: string) => subscribe(db, { email, list: "jobs", source: "feed" }, at(iso));
  const first = await sub("2026-12-05T10:00:00Z");
  await releaseConfirmation(db, first.subscriber.id);
  assert.equal(await confirm(db, first.kind === "pending" ? first.confirmToken : "", at("2026-12-05T10:00:10Z")), null);
  assert.equal((await sub("2026-12-05T10:00:10Z")).kind, "pending", "no one-minute wait after a failed send");
  assert.equal((await findCount(email)), 1);
});
const findCount = async (email: string) => (await db.prepare("SELECT confirm_count AS n FROM email_subscribers WHERE email=?").bind(email).first<{ n: number }>())?.n;

test("a signed-in account with its own verified address skips confirmation; others still confirm", async () => {
  const account = { id: "user-1", email: "Brand@Example.com", emailVerified: true };
  const on = await subscribe(db, { email: "brand@example.com", list: "creators", source: "posted", account }, MONDAY);
  assert.equal(on.kind, "subscribed");
  assert.equal(on.subscriber.user_id, "user-1");
  const other = await subscribe(db, { email: "someone-else@example.com", list: "jobs", source: "feed", account }, MONDAY);
  assert.equal(other.kind, "pending", "a different address must confirm");
  const unverified = await subscribe(db, { email: "new@example.com", list: "jobs", source: "applied", account: { id: "user-2", email: "new@example.com", emailVerified: false } }, MONDAY);
  assert.equal(unverified.kind, "pending");
});

test("settings toggles: on, off, and a sign-up made before signing in counts", async () => {
  const account = { id: "user-3", email: "creator@example.com", emailVerified: true };
  await subscribe(db, { email: "creator@example.com", list: "jobs", source: "feed" }, MONDAY);
  assert.deepEqual(await accountLists(db, account.email), { jobs: "pending", creators: null });
  assert.equal((await setAccountList(db, account, "jobs", true, "settings", MONDAY)).kind, "subscribed");
  assert.equal((await setAccountList(db, account, "jobs", false, "settings", MONDAY)).kind, "off");
  assert.deepEqual(await accountLists(db, account.email), { jobs: "unsubscribed", creators: null });
});

test("unsubscribe by token is idempotent, takes a reason, and resubscribe needs a past confirmation", async () => {
  const pending = await subscribe(db, { email: "never@example.com", list: "jobs", source: "feed" }, MONDAY);
  const neverToken = pending.subscriber.token;
  assert.equal((await unsubscribe(db, neverToken))?.status, "unsubscribed");
  assert.equal(await resubscribe(db, neverToken), null, "never confirmed, so it must confirm again");

  const result = await subscribe(db, { email: "leaving@example.com", list: "jobs", source: "feed" }, MONDAY);
  if (result.kind === "pending") await confirm(db, result.confirmToken, MONDAY);
  const token = result.subscriber.token;
  assert.equal(await recordUnsubscribeReason(db, token, "too_often"), false, "only after unsubscribing");
  assert.equal((await unsubscribe(db, token))?.status, "unsubscribed");
  assert.equal((await unsubscribe(db, token))?.status, "unsubscribed");
  assert.equal(await recordUnsubscribeReason(db, token, "spam!"), false);
  assert.equal(await recordUnsubscribeReason(db, token, "found_work"), true);
  assert.equal((await subscriberByToken(db, token))?.unsubscribe_reason, "found_work");
  assert.equal((await resubscribe(db, token))?.status, "subscribed");
  assert.equal(await unsubscribe(db, "short"), null);
});

test("the Monday window opens at 14:00 UTC and closes 24 hours later", () => {
  assert.equal(currentEdition(at("2026-12-07T13:59:59Z")), null);
  assert.equal(currentEdition(at("2026-12-07T14:00:00Z"))?.edition, "2026-12-07");
  assert.equal(currentEdition(at("2026-12-08T13:59:59Z"))?.edition, "2026-12-07", "Tuesday morning still finishes Monday's");
  assert.equal(currentEdition(at("2026-12-08T14:00:00Z")), null);
  assert.equal(currentEdition(at("2026-12-13T15:00:00Z")), null, "Sunday");
});

async function addJob(id: string, publishedAt: string, extra: { featured_until?: string; closing_at?: string; status?: string; cash_amount?: number } = {}) {
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, compensation_type, compensation_text, cash_amount, deliverables, closing_at, featured_until, created_at, updated_at, published_at)
    VALUES (?, ?, 'Example brand', ?, 'Brief', 'cash', ?, ?, '3 × 30s vertical video', ?, ?, ?, ?, ?)`)
    .bind(id, extra.status ?? "published", `Job ${id} <b>`, `$${extra.cash_amount ?? 300} flat`, extra.cash_amount ?? 300, extra.closing_at ?? "2027-01-30T00:00:00.000Z", extra.featured_until ?? null, publishedAt, publishedAt, publishedAt).run();
}
async function confirmedSubscriber(email: string, confirmedAt = "2026-12-01T10:00:00Z") {
  const result = await subscribe(db, { email, list: "jobs", source: "feed" }, at(confirmedAt));
  if (result.kind === "pending") await confirm(db, result.confirmToken, at(confirmedAt));
  return result.subscriber;
}

test("the Monday email skips a thin week and needs a postal address", async () => {
  await confirmedSubscriber("reader@example.com");
  const sent: string[] = [];
  const send: DigestSend = async message => { sent.push(message.to); return "msg"; };
  await addJob("a", "2026-12-03T10:00:00Z");
  await addJob("b", "2026-12-04T10:00:00Z");
  assert.deepEqual(await sendDigestBatch(db, send, { postalAddress: "1 Main St", now: MONDAY }), { status: "skipped", jobs: 2 });
  await addJob("c", "2026-12-05T10:00:00Z");
  assert.deepEqual(await sendDigestBatch(db, send, { postalAddress: "", now: MONDAY }), { status: "no-postal-address" });
  assert.deepEqual(await sendDigestBatch(db, send, { postalAddress: "1 Main St", now: at("2026-12-09T15:00:00Z") }), { status: "outside-window" });
  assert.deepEqual(sent, []);
});

test("the Monday email goes once per edition to confirmed subscribers, with new open jobs only", async () => {
  await confirmedSubscriber("one@example.com");
  await confirmedSubscriber("two@example.com");
  await subscribe(db, { email: "pending@example.com", list: "jobs", source: "feed" }, at("2026-12-02T10:00:00Z"));
  const gone = await confirmedSubscriber("gone@example.com");
  await unsubscribe(db, gone.token);
  await confirmedSubscriber("late@example.com", "2026-12-07T14:30:00Z");
  await subscribe(db, { email: "brand@example.com", list: "creators", source: "posted", account: { id: "u", email: "brand@example.com", emailVerified: true } }, at("2026-12-01T10:00:00Z"));
  await addJob("old", "2026-11-20T10:00:00Z");
  await addJob("closed", "2026-12-03T10:00:00Z", { status: "closed" });
  await addJob("expired", "2026-12-03T10:00:00Z", { closing_at: "2026-12-06T00:00:00.000Z" });
  await addJob("n1", "2026-12-02T10:00:00Z", { cash_amount: 600 });
  await addJob("n2", "2026-12-03T10:00:00Z");
  await addJob("n3", "2026-12-06T10:00:00Z", { featured_until: "2026-12-20T00:00:00.000Z" });
  await addJob("after", "2026-12-07T14:10:00Z");

  const messages: Parameters<DigestSend>[0][] = [];
  const send: DigestSend = async message => { messages.push(message); return `id-${messages.length}`; };
  const result = await sendDigestBatch(db, send, { postalAddress: "1 Main St, Austin TX", now: MONDAY });
  assert.deepEqual(result, { status: "sent", edition: "2026-12-07", jobs: 3, sent: 2, failed: 0, remaining: false });
  assert.deepEqual(messages.map(m => m.to).sort(), ["one@example.com", "two@example.com"], "not pending, unsubscribed, confirmed after the window opened, or the brand list");
  const [first] = messages;
  assert.equal(first.from.email, "jobs@ugc.community");
  assert.equal(first.subject, "3 new UGC jobs, up to $600");
  assert.match(first.headers["List-Unsubscribe"], /^<https:\/\/ugc\.community\/api\/email\/unsubscribe\?token=[\w-]+>$/);
  assert.equal(first.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(first.html.indexOf("Job n3") < first.html.indexOf("Job n1"), "featured first");
  assert.ok(!first.html.includes("Job old") && !first.html.includes("Job closed") && !first.html.includes("Job expired") && !first.html.includes("Job after"));
  assert.ok(first.html.includes("Job n1 &lt;b&gt;"), "titles are escaped");
  assert.ok(first.text.includes("1 Main St, Austin TX") && first.html.includes("1 Main St, Austin TX"));

  assert.equal((await sendDigestBatch(db, send, { postalAddress: "1 Main St", now: at("2026-12-07T15:10:00Z") })).status, "sent");
  assert.equal(messages.length, 2, "a later run sends nobody the same edition twice");
});

test("a throttled send is released for the next run; any other failure is never retried", async () => {
  await confirmedSubscriber("a@example.com", "2026-12-01T10:00:00Z");
  await confirmedSubscriber("b@example.com", "2026-12-01T11:00:00Z");
  for (const id of ["j1", "j2", "j3"]) await addJob(id, "2026-12-04T10:00:00Z");
  const fail = (code: string): DigestSend => async () => { throw Object.assign(new Error("no"), { code }); };
  const throttled = await sendDigestBatch(db, fail("E_RATE_LIMIT_EXCEEDED"), { postalAddress: "1 Main St", now: MONDAY });
  assert.equal(throttled.status, "throttled");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM email_sends").first<{ n: number }>())?.n, 0);
  const rejected = await sendDigestBatch(db, fail("E_RECIPIENT_SUPPRESSED"), { postalAddress: "1 Main St", now: MONDAY });
  assert.deepEqual(rejected, { status: "sent", edition: "2026-12-07", jobs: 3, sent: 0, failed: 2, remaining: false });
  const sent: string[] = [];
  await sendDigestBatch(db, async message => { sent.push(message.to); return "x"; }, { postalAddress: "1 Main St", now: MONDAY });
  assert.deepEqual(sent, []);
});

test("email content: confirmation copy, subject and unsubscribe headers", () => {
  const confirmation = confirmationEmail("jobs", "https://ugc.community/api/email/confirm?token=abc");
  assert.equal(confirmation.subject, "Confirm your Monday jobs email");
  assert.ok(confirmation.text.includes("https://ugc.community/api/email/confirm?token=abc"));
  assert.equal(confirmationEmail("creators", "https://x").subject, "Confirm your weekly list of available creators");
  assert.equal(digestSubject([{ cash_amount: null } as never, { cash_amount: 0 } as never]), "2 new UGC jobs this week");
  assert.deepEqual(unsubscribeHeaders("https://ugc.community/u"), { "List-Unsubscribe": "<https://ugc.community/u>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
  const html = digestEmail({ jobs: [], edition: "2026-12-07", now: MONDAY, unsubscribeUrl: "https://u/?a=1&b=2", preferencesUrl: "https://p", signedUpAt: "2026-12-01T10:00:00Z", postalAddress: "1 <Main> St" }).html;
  assert.ok(html.includes("https://u/?a=1&amp;b=2") && html.includes("1 &lt;Main&gt; St") && html.includes("Mon, Dec 7"));
});

test("analytics records the sign-up spot, never the address", () => {
  assert.ok(SERVER_EVENTS.includes("email_subscribed"));
  assert.ok(propertiesSchema.safeParse({ placement: "applied" }).success);
  assert.ok(propertiesSchema.safeParse({ form: "email" }).success);
  assert.equal(propertiesSchema.safeParse({ placement: "maya@example.com" }).success, false);
});
