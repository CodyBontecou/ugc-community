import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { EmailDeliveryError } from "../email/delivery";
import { submitApplication, type Application } from "./applications";
import { brandSender, ownerEmail } from "./brand-email";
import { saveCreatorProfile } from "./profiles";
import { sendDueResultsEmails } from "./results-email";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const DEAD = "support@dead.example";
const suppressed = () => new EmailDeliveryError("E_RECIPIENT_SUPPRESSED");
const profile = { name: "Jamie", headline: "Skincare UGC creator", bio: "I make skincare product demonstrations and reviews.", location: "US", niches: "Skincare", availability: "November", instagram: "https://instagram.com/jamie", tiktok: "", youtube: "", portfolio: "" };
const input = { message: "I create skincare demos and would love to make your launch video.", consent: true };
const creator = (id: string) => ({ id, email: `${id}@example.com`, emailVerified: true });
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

async function listing(id: string, owner: { email: string; verified?: number; status?: string } | null, publishedDaysAgo = 0) {
  const now = new Date(Date.now() - publishedDaysAgo * 86400_000).toISOString();
  if (owner) await db.prepare("INSERT INTO users (id, name, email, email_verified, status, created_at, updated_at) VALUES (?, 'Owner', ?, ?, ?, 0, 0)")
    .bind(`owner-${id}`, owner.email, owner.verified ?? 1, owner.status ?? "active").run();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, submitter_email, submitter_user_id, application_url, created_at, updated_at, published_at)
    VALUES (?, 'published', 'Brand', 'Launch', 'Make a video', ?, ?, ?, '', ?, ?, ?)`).bind(id, DEAD, DEAD, owner ? `owner-${id}` : null, now, now, now).run();
}
const saved = (jobId: string) => db.prepare("SELECT status, recipient, failure_retryable FROM board_applications WHERE job_id=?").bind(jobId).first<Pick<Application, "status" | "recipient" | "failure_retryable">>();

test("only a verified, active, different account email is a fallback", async () => {
  await listing("ok", { email: "ok@owner.example" });
  await listing("unverified", { email: "unverified@owner.example", verified: 0 });
  await listing("banned", { email: "banned@owner.example", status: "banned" });
  await listing("placeholder", { email: "x@tiktok.placeholder.invalid" });
  await listing("nobody", null);
  assert.equal(await ownerEmail(db, "ok", DEAD), "ok@owner.example");
  assert.equal(await ownerEmail(db, "ok", "OK@owner.example"), null);
  for (const id of ["unverified", "banned", "placeholder", "nobody"]) assert.equal(await ownerEmail(db, id, DEAD), null, id);
});

test("an application to a dead address goes to the owner's account email and records it", async () => {
  await listing("app", { email: "app@owner.example" }); await saveCreatorProfile(db, "app-creator", profile);
  const tried: [string, string | undefined][] = [];
  const result = await submitApplication(db, creator("app-creator"), "app", input, async application => {
    tried.push([application.recipient, application.undeliverable]);
    if (application.recipient === DEAD) throw suppressed();
    return "sent-id";
  });
  assert.deepEqual(tried, [[DEAD, undefined], ["app@owner.example", DEAD]]);
  assert.equal(result.status, "sent");
  assert.deepEqual(await saved("app"), { status: "sent", recipient: "app@owner.example", failure_retryable: 0 });
});

test("an unclear fallback send is never repeated", async () => {
  await listing("unclear", { email: "unclear@owner.example" }); await saveCreatorProfile(db, "unclear-creator", profile);
  await assert.rejects(() => submitApplication(db, creator("unclear-creator"), "unclear", input, async application => {
    throw application.recipient === DEAD ? suppressed() : new Error("Timeout");
  }), /could not be confirmed/);
  assert.equal((await saved("unclear"))?.status, "sending");
});

test("with no fallback the creator isn't told to retry, and the saved application follows a corrected address", async () => {
  await listing("fixed", null); await saveCreatorProfile(db, "fixed-creator", profile);
  await assert.rejects(() => submitApplication(db, creator("fixed-creator"), "fixed", input, async () => { throw suppressed(); }),
    (error: { retryable?: boolean; status?: number; message: string }) => error.retryable === false && error.status === 409 && /isn’t accepting mail/.test(error.message));
  assert.equal((await saved("fixed"))?.status, "failed");
  await db.prepare("UPDATE board_jobs SET application_email='real@dead.example' WHERE id='fixed'").run();
  const sentTo: string[] = [];
  await submitApplication(db, creator("fixed-creator"), "fixed", input, async application => { sentTo.push(application.recipient); return "id"; });
  assert.deepEqual(sentTo, ["real@dead.example"]);
  assert.deepEqual(await saved("fixed"), { status: "sent", recipient: "real@dead.example", failure_retryable: 0 });
});

test("the results email reaches the owner once, with a note, and a dead end isn't tried again", async () => {
  await db.prepare("DELETE FROM board_applications").run(); await db.prepare("DELETE FROM board_jobs").run();
  await listing("reachable", { email: "reachable@owner.example" }, 4);
  await listing("unreachable", null, 4);
  await listing("opted-out", { email: "optout@owner.example" }, 4);
  await db.prepare("INSERT INTO board_results_email_optouts (email, created_at) VALUES ('optout@owner.example', '2026-12-01')").run();
  const tried: string[] = [], delivered: { to: string; html: string; text: string }[] = [];
  const send = brandSender(db, async (message: { to: string; html: string; text: string; headers: Record<string, string> }) => {
    tried.push(message.to);
    if (message.to === DEAD) throw suppressed();
    delivered.push(message); return "id";
  }, "https://ugc.community");
  const options = { secret: "test-secret", postalAddress: "1 Test St" };
  await sendDueResultsEmails(db, send, options);
  assert.deepEqual(delivered.map(message => message.to), ["reachable@owner.example"]);
  for (const body of [delivered[0].html, delivered[0].text]) { assert.match(body, /support@dead\.example/); assert.match(body, /dashboard\/postings/); }
  const count = tried.length;
  assert.equal((await sendDueResultsEmails(db, send, options)).status, "none-due");
  assert.equal(tried.length, count);
});

test("other failures still throw, so the sweep tries again", async () => {
  const send = brandSender(db, async () => { throw new EmailDeliveryError("E_RATE_LIMIT_EXCEEDED"); });
  await assert.rejects(() => send({ to: DEAD, html: "", text: "", headers: { "X-Listing-ID": "reachable" } }), /not confirmed/);
});
