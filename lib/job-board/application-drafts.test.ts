import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { claimDraft, completeDraft, deleteExpiredDrafts, draftByToken, draftConfirmEmail, DRAFT_LIMITS, saveApplicationDraft, sha256 } from "./application-drafts";
import { getCreatorProfile, saveCreatorProfile, starterProfile } from "./profiles";
import type { Application } from "./applications";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const profile = starterProfile({ name: "Gia Guest", link: "tiktok.com/@gia", niches: "Skincare" });
const message = "I make skincare demos and would love to film your launch video.";
const sent: Application[] = [];
const send = async (application: Application) => { sent.push(application); return `provider-${sent.length}`; };
const user = (email: string, id = email) => ({ id, email, emailVerified: true });
const draft = (jobId: string, email: string, extra: Record<string, unknown> = {}) => ({ jobId, email, profile, message, consent: true, ...extra });

async function job(id: string, { email = "casting@brand.test" as string | null, closingAt = null as string | null } = {}) {
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, application_url, closing_at, created_at, updated_at, published_at)
    VALUES (?, 'published', 'Glow Co', 'Serum launch', 'Film a serum video', ?, 'https://example.com/form', ?, ?, ?, ?)`).bind(id, email, closingAt, now, now, now).run();
}

test("a draft is saved, its link signs in once, and confirming sends it through the usual path", async () => {
  await job("draft-job");
  const saved = await saveApplicationDraft(db, draft("draft-job", " Gia@Example.com "), { ipHash: "ip-a" });
  assert.equal(saved.email, "gia@example.com");
  const row = await db.prepare("SELECT * FROM board_application_drafts WHERE id=?").bind(saved.id).first<{ token_hash: string; expires_at: string }>();
  assert.equal(row?.token_hash, await sha256(saved.token), "only the token's hash is stored");
  assert.ok(Date.parse(row!.expires_at) > Date.now() + 6.9 * 86400_000);
  assert.equal(sent.length, 0, "nothing goes to the brand before the click");

  assert.equal((await draftByToken(db, saved.token)).kind, "ready");
  const claim = await claimDraft(db, saved.token);
  assert.deepEqual(claim, { id: saved.id, jobId: "draft-job", email: "gia@example.com", name: "Gia Guest" });
  assert.equal(await claimDraft(db, saved.token), null, "the link signs in only once");
  assert.equal((await draftByToken(db, saved.token)).kind, "used");

  await assert.rejects(completeDraft(db, user("someone@else.com"), saved.id, send), /isn’t yours/);
  const done = await completeDraft(db, user("Gia@example.com", "gia"), saved.id, send);
  assert.equal(done.application.status, "sent");
  assert.equal(done.savedProfile, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message, message);
  assert.equal(sent[0].recipient, "casting@brand.test");
  assert.equal((await getCreatorProfile(db, "gia"))?.searchable, false, "the starter profile starts unlisted");
  assert.equal((await draftByToken(db, saved.token)).kind, "sent");
  assert.equal((await db.prepare("SELECT via_draft FROM board_applications WHERE id=?").bind(done.application.id).first<{ via_draft: number }>())?.via_draft, 1);
  const day = await db.prepare("SELECT saved, confirmed FROM board_application_draft_days WHERE day=?").bind(new Date().toISOString().slice(0, 10)).first<{ saved: number; confirmed: number }>();
  assert.deepEqual(day, { saved: 1, confirmed: 1 });
  // Following the link again changes nothing.
  const again = await completeDraft(db, user("gia@example.com", "gia"), saved.id, send);
  assert.equal(again.application.id, done.application.id);
  assert.equal(sent.length, 1);
  await assert.rejects(saveApplicationDraft(db, draft("draft-job", "gia@example.com"), { ipHash: "ip-a" }), /already applied/);
});

test("an existing profile is never overwritten by a draft", async () => {
  await job("keep-profile");
  await saveCreatorProfile(db, "kept", { ...profile, name: "Kept Name", headline: "My real headline" });
  const saved = await saveApplicationDraft(db, draft("keep-profile", "kept@example.com", { profile: starterProfile({ name: "Other", link: "tiktok.com/@other", niches: "" }) }), { ipHash: null });
  await claimDraft(db, saved.token);
  const done = await completeDraft(db, user("kept@example.com", "kept"), saved.id, send);
  assert.equal(done.savedProfile, false);
  assert.equal((await getCreatorProfile(db, "kept"))?.profile.headline, "My real headline");
  assert.equal(JSON.parse(done.application.profile_json).name, "Kept Name", "the brand gets the saved profile");
});

test("an unclaimed draft can't be sent by a signed-in session alone", async () => {
  await job("unclaimed");
  const saved = await saveApplicationDraft(db, draft("unclaimed", "u@example.com"), { ipHash: null });
  await assert.rejects(completeDraft(db, user("u@example.com"), saved.id, send), /isn’t yours/);
});

test("rewriting replaces the draft and its link; resends are spaced and capped", async () => {
  await job("rewrite");
  const t0 = new Date();
  const first = await saveApplicationDraft(db, draft("rewrite", "r@example.com"), { ipHash: null, now: t0 });
  await assert.rejects(saveApplicationDraft(db, draft("rewrite", "r@example.com"), { ipHash: null, now: new Date(t0.getTime() + 10_000) }), /Wait a minute/);
  const second = await saveApplicationDraft(db, draft("rewrite", "r@example.com", { message: `${message} Updated.` }), { ipHash: null, now: new Date(t0.getTime() + 61_000) });
  assert.equal(second.id, first.id);
  assert.equal((await draftByToken(db, first.token)).kind, "missing", "the old link stops working");
  assert.equal((await draftByToken(db, second.token)).kind, "ready");
  await saveApplicationDraft(db, draft("rewrite", "r@example.com"), { ipHash: null, now: new Date(t0.getTime() + 122_000) });
  await assert.rejects(saveApplicationDraft(db, draft("rewrite", "r@example.com"), { ipHash: null, now: new Date(t0.getTime() + 200_000) }), /a few times/);
  const row = await db.prepare("SELECT sends FROM board_application_drafts WHERE id=?").bind(first.id).first<{ sends: number }>();
  assert.equal(row?.sends, DRAFT_LIMITS.sendsPerDraft);
});

test("drafts are limited per address and per IP", async () => {
  for (let i = 0; i < DRAFT_LIMITS.perIp + 1; i++) await job(`limit-${i}`);
  for (let i = 0; i < DRAFT_LIMITS.perEmail; i++) await saveApplicationDraft(db, draft(`limit-${i}`, "busy@example.com"), { ipHash: `ip-${i}` });
  await assert.rejects(saveApplicationDraft(db, draft(`limit-${DRAFT_LIMITS.perEmail}`, "busy@example.com"), { ipHash: "ip-new" }), /Too many/);
  for (let i = 0; i < DRAFT_LIMITS.perIp; i++) await saveApplicationDraft(db, draft(`limit-${i}`, `p${i}@example.com`), { ipHash: "same-ip" });
  await assert.rejects(saveApplicationDraft(db, draft(`limit-${DRAFT_LIMITS.perIp}`, "fresh@example.com"), { ipHash: "same-ip" }), /Too many/);
});

test("closed, external-only and missing listings take no drafts; a listing that closes before the click sends nothing", async () => {
  await job("external", { email: null });
  await assert.rejects(saveApplicationDraft(db, draft("external", "x@example.com"), { ipHash: null }), /does not accept email/);
  await job("past", { closingAt: new Date(Date.now() - 1000).toISOString() });
  await assert.rejects(saveApplicationDraft(db, draft("past", "x@example.com"), { ipHash: null }), /no longer open/);
  await assert.rejects(saveApplicationDraft(db, draft("nope", "x@example.com"), { ipHash: null }), /no longer open/);

  await job("closes");
  const saved = await saveApplicationDraft(db, draft("closes", "late@example.com"), { ipHash: null });
  await claimDraft(db, saved.token);
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id='closes'").run();
  const lookup = await draftByToken(db, saved.token);
  assert.equal(lookup.kind !== "missing" && lookup.job.open, false);
  const before = sent.length;
  await assert.rejects(completeDraft(db, user("late@example.com", "late"), saved.id, send), /no longer open/);
  assert.equal(sent.length, before);
  assert.equal(await getCreatorProfile(db, "late"), null, "nothing is saved for a closed listing");
});

test("a honeypot value, a bad email or a short message is refused", async () => {
  await job("checks");
  await assert.rejects(saveApplicationDraft(db, draft("checks", "h@example.com", { website: "spam" }), { ipHash: null }));
  await assert.rejects(saveApplicationDraft(db, draft("checks", "not-an-email"), { ipHash: null }));
  await assert.rejects(saveApplicationDraft(db, draft("checks", "h@example.com", { message: "hi" }), { ipHash: null }));
  await assert.rejects(saveApplicationDraft(db, draft("checks", "h@example.com", { consent: false }), { ipHash: null }));
});

test("expired drafts are deleted and their links stop working", async () => {
  await job("expiry");
  const old = new Date(Date.now() - 8 * 86400_000);
  const saved = await saveApplicationDraft(db, draft("expiry", "old@example.com"), { ipHash: null, now: old });
  assert.equal((await draftByToken(db, saved.token)).kind, "missing");
  assert.equal(await claimDraft(db, saved.token), null);
  assert.ok(await deleteExpiredDrafts(db) >= 1);
  assert.equal(await db.prepare("SELECT 1 FROM board_application_drafts WHERE id=?").bind(saved.id).first(), null);
});

test("the confirm email names the brand, links the confirm page and escapes the message", () => {
  const email = draftConfirmEmail({ company: "Glow <Co>", title: "Serum", url: "https://ugc.community/jobs/j/apply/confirm?token=abc", message: "<b>hi</b>", origin: "https://ugc.community" });
  assert.equal(email.subject, "Confirm to send your application to Glow <Co>");
  assert.match(email.html, /Glow &lt;Co&gt;/);
  assert.match(email.html, /&lt;b&gt;hi&lt;\/b&gt;/);
  assert.match(email.text, /apply\/confirm\?token=abc/);
});

test("the jobs email choice is kept on the draft, and a rewrite updates it", async () => {
  await job("jobs-email");
  const t0 = new Date();
  const first = await saveApplicationDraft(db, draft("jobs-email", "je@example.com", { jobsEmail: true }), { ipHash: null, now: t0 });
  const read = async () => (await db.prepare("SELECT jobs_email FROM board_application_drafts WHERE id=?").bind(first.id).first<{ jobs_email: number }>())?.jobs_email;
  assert.equal(await read(), 1);
  await saveApplicationDraft(db, draft("jobs-email", "je@example.com"), { ipHash: null, now: new Date(t0.getTime() + 61_000) });
  assert.equal(await read(), 0, "unticked on the rewrite");
  await claimDraft(db, (await saveApplicationDraft(db, draft("jobs-email", "je@example.com", { jobsEmail: true }), { ipHash: null, now: new Date(t0.getTime() + 122_000) })).token);
  const { draft: done } = await completeDraft(db, user("je@example.com"), first.id, send);
  assert.equal(done.jobs_email, 1, "the send step sees the choice");
});
