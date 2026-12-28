import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { confirm, findSubscriber, releaseConfirmation, subscribe, unsubscribe } from "./store";
import { sendDueConfirmReminders } from "./confirm-reminder";
import { confirmationEmail } from "./emails";
import type { DigestSend } from "./digest";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => { await db.prepare("DELETE FROM email_subscribers").run(); });
after(async () => { await mf.dispose(); });

const at = (iso: string) => new Date(iso), T0 = at("2026-12-28T10:00:00Z"), DUE = at("2026-12-29T10:00:00Z");
type Mail = Parameters<DigestSend>[0];
const run = async (now: Date, fail?: string) => {
  const mails: Mail[] = [];
  const result = await sendDueConfirmReminders(db, async mail => { if (fail) throw Object.assign(new Error("no"), { code: fail }); mails.push(mail); return "id"; }, { postalAddress: "1 Main St", origin: "https://ugc.community", now });
  return { ...result, mails };
};
const signUp = async (email = "maya@example.com", now = T0) => {
  const result = await subscribe(db, { email, list: "jobs", source: "feed" }, now);
  assert.equal(result.kind, "pending");
  return result.kind === "pending" ? result.confirmToken : "";
};
const linkToken = (mail: Mail) => decodeURIComponent(mail.text.match(/api\/email\/confirm\?token=(\S+)/)![1]);

test("one reminder after a day; both links confirm", async () => {
  const first = await signUp();
  assert.equal((await run(at("2026-12-29T09:59:00Z"))).mails.length, 0, "not before a day");
  const { mails } = await run(DUE);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, "maya@example.com");
  assert.match(mails[0].headers["List-Unsubscribe"], /api\/email\/unsubscribe\?token=/);
  assert.match(mails[0].text, /1 Main St/);
  assert.equal((await run(at("2026-12-30T10:00:00Z"))).mails.length, 0, "never a second one");
  assert.equal((await confirm(db, linkToken(mails[0]), at("2027-01-05T09:00:00Z")))?.status, "subscribed", "the reminder's link has its own 7 days");
  assert.equal(await confirm(db, first, at("2027-01-05T09:00:00Z")), null, "the first link has expired by then");
  await signUp("ana@example.com");
  const original = await signUp("ana@example.com", at("2026-12-28T10:05:00Z"));
  assert.equal((await run(at("2026-12-29T10:05:00Z"))).mails.length, 1);
  assert.equal((await confirm(db, original, at("2026-12-29T12:00:00Z")))?.status, "subscribed", "the first link still works after the reminder");
});

test("no reminder once confirmed, unsubscribed, undelivered, or promised none", async () => {
  await confirm(db, await signUp("confirmed@example.com"), T0);
  await signUp("gone@example.com");
  await unsubscribe(db, (await findSubscriber(db, "gone@example.com", "jobs"))!.token, T0);
  await signUp("undelivered@example.com");
  await releaseConfirmation(db, (await findSubscriber(db, "undelivered@example.com", "jobs"))!.id);
  await signUp("before@example.com"); // Signed up before the migration: no due time.
  await db.prepare("UPDATE email_subscribers SET confirm_remind_at=NULL WHERE email='before@example.com'").run();
  assert.deepEqual(await run(DUE), { sent: 0, failed: 0, throttled: false, mails: [] });
});

test("signing up again doesn't earn a second reminder", async () => {
  await signUp();
  assert.equal((await run(DUE)).sent, 1);
  await signUp("maya@example.com", at("2026-12-31T10:00:00Z"));
  assert.equal((await run(at("2027-01-02T10:00:00Z"))).sent, 0);
});

test("a throttled send is retried; any other failure is not", async () => {
  await signUp();
  assert.equal((await run(DUE, "E_RATE_LIMIT_EXCEEDED")).throttled, true);
  assert.equal((await run(DUE, "E_UNKNOWN")).failed, 1);
  assert.equal((await run(DUE)).sent, 0);
});

test("the confirmation email says a reminder may follow", () => {
  const mail = confirmationEmail("jobs", "https://ugc.community/x");
  for (const body of [mail.html, mail.text]) assert.match(body, /remind you once/);
});
