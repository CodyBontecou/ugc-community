import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { saveCreatorProfile } from "./profiles";
import { createInvite, dropStaleInvites, inviteActivity, inviteFor, inviteToken, invitableListings, reportInviteByToken, sendDueInvites, setInviteBlock, setInvitesOffByToken, INVITE_LIMITS } from "./invites";
import { reviewInvites } from "./invite-review";

const SECRET = "test-secret";
const NOW = new Date("2026-12-08T12:00:00.000Z");
const DAY = 86400_000;

async function withDb(run: (db: D1Database) => Promise<void>) {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try { const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD; await applyJobBoardMigrations(db); await run(db); } finally { await mf.dispose(); }
}
const profile = (name: string) => ({ name, headline: "Beauty UGC creator", bio: "I film honest product demos for skincare brands.", location: "Austin, TX",
  niches: "beauty, skincare", availability: "", instagram: "https://instagram.com/example", tiktok: "", youtube: "", portfolio: "" });
const addUser = (db: D1Database, id: string) =>
  db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status) VALUES (?, ?, ?, 1, 0, 0, 'active')").bind(id, id, `${id}@example.com`).run();
async function creator(db: D1Database, id: string, listed = true) {
  await addUser(db, id);
  return (await saveCreatorProfile(db, id, { ...profile(`${id} Creator`), searchable: listed })).publicSlug!;
}
async function job(db: D1Database, id: string, owner: string, status = "published") {
  const iso = NOW.toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_url, compensation_text, deliverables, created_at, updated_at, published_at, submitter_user_id)
    VALUES (?, ?, 'Acme', 'Skincare launch videos', 'Film three demos', 'https://example.com/apply', '$150 per video', '3 TikToks', ?, ?, ?, ?)`).bind(id, status, iso, iso, iso, owner).run();
}
const sends = () => {
  const sent: { to: string; subject: string; html: string; headers: Record<string, string>; from: { email: string } }[] = [];
  return { sent, send: async (message: typeof sent[number]) => { sent.push(message); } };
};

test("a brand can invite a listed creator to its own live listing, once, up to 10 per listing", () => withDb(async db => {
  await addUser(db, "brand"); await addUser(db, "other-brand");
  await job(db, "live", "brand"); await job(db, "pending", "brand", "pending_review"); await job(db, "theirs", "other-brand");
  const slug = await creator(db, "maya");
  await creator(db, "hidden", false);

  assert.deepEqual((await invitableListings(db, "brand", "maya", NOW.toISOString())).map(row => row.id), ["live"], "only its live listings");
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: slug, jobId: "theirs" }, NOW), /own live listings/);
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: slug, jobId: "pending" }, NOW), /own live listings/);
  await assert.rejects(createInvite(db, { brandUserId: "maya", creatorSlug: slug, jobId: "live" }, NOW), /own live listings/, "not yourself");
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: "hidden-creator-x", jobId: "live" }, NOW), /isn’t listed/);

  const first = await createInvite(db, { brandUserId: "brand", creatorSlug: slug, jobId: "live" }, NOW);
  assert.equal(first.queued, false); assert.equal(first.invitesLeft, INVITE_LIMITS.perListing - 1);
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: slug, jobId: "live" }, NOW), /already invited/);

  for (let i = 1; i < INVITE_LIMITS.perListing; i++) await createInvite(db, { brandUserId: "brand", creatorSlug: await creator(db, `c${i}`), jobId: "live" }, NOW);
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: await creator(db, "c-extra"), jobId: "live" }, NOW), /10 invites/);
}));

test("creators who turned invites off, or already applied, can't be invited", () => withDb(async db => {
  await addUser(db, "brand"); await job(db, "live", "brand");
  const off = await creator(db, "off");
  await saveCreatorProfile(db, "off", { ...profile("off Creator"), invitesOff: true });
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: off, jobId: "live" }, NOW), /turned invites off/);
  const applied = await creator(db, "applied");
  await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    VALUES ('a1', 'live', 'applied', 'r@example.com', 'applied@example.com', 'x', 'Acme', '{}', 'hi', 'sent', ?)`).bind(NOW.toISOString()).run();
  await assert.rejects(createInvite(db, { brandUserId: "brand", creatorSlug: applied, jobId: "live" }, NOW), /already applied/);
}));

test("a creator gets at most 3 invites a week: the 4th waits until the oldest is a week old", () => withDb(async db => {
  const slug = await creator(db, "maya");
  for (let i = 0; i < 4; i++) { await addUser(db, `b${i}`); await job(db, `j${i}`, `b${i}`); }
  for (let i = 0; i < 3; i++) assert.equal((await createInvite(db, { brandUserId: `b${i}`, creatorSlug: slug, jobId: `j${i}` }, new Date(NOW.getTime() + i * 3600_000))).queued, false);
  const fourth = await createInvite(db, { brandUserId: "b3", creatorSlug: slug, jobId: "j3" }, new Date(NOW.getTime() + 4 * 3600_000));
  assert.equal(fourth.queued, true);
  const row = await db.prepare("SELECT send_after FROM board_invites WHERE job_id='j3'").first<{ send_after: string }>();
  assert.equal(row?.send_after, new Date(NOW.getTime() + 7 * DAY).toISOString());

  const mail = sends();
  assert.equal((await sendDueInvites(db, mail.send, { secret: SECRET }, new Date(NOW.getTime() + 5 * 3600_000))).sent, 3, "the queued one waits");
  assert.equal((await sendDueInvites(db, mail.send, { secret: SECRET }, new Date(NOW.getTime() + 7 * DAY + 60_000))).sent, 1, "and goes a week later");
}));

test("the invite email comes from us, hides addresses, and links to the job and the settings page", () => withDb(async db => {
  await addUser(db, "brand"); await job(db, "live", "brand");
  const slug = await creator(db, "maya");
  await createInvite(db, { brandUserId: "brand", creatorSlug: slug, jobId: "live" }, NOW);
  const mail = sends();
  assert.deepEqual(await sendDueInvites(db, mail.send, { secret: SECRET, origin: "https://ugc.community" }, NOW), { due: 1, sent: 1, failed: 0 });
  const [message] = mail.sent;
  assert.equal(message.to, "maya@example.com");
  assert.equal(message.from.email, "noreply@ugc.community");
  assert.equal(message.subject, "Acme invited you to apply: Skincare launch videos");
  assert.match(message.html, /Hi maya,/);
  assert.match(message.html, /\/jobs\/live\?utm_source=ugc\.community&amp;utm_medium=email&amp;utm_campaign=invite|\/jobs\/live\?utm_source=ugc.community&utm_medium=email&utm_campaign=invite/);
  assert.match(message.html, /\/email\/invites\?token=/);
  assert.equal(message.html.includes("brand@example.com"), false, "never the brand's address");
  assert.match(message.headers["List-Unsubscribe"], /\/api\/job-board\/invites\/settings\?token=/);
  assert.equal((await sendDueInvites(db, mail.send, { secret: SECRET }, NOW)).sent, 0, "sent once");
}));

test("a failed send is released, not retried forever, and doesn't count toward the weekly cap", () => withDb(async db => {
  await addUser(db, "brand"); await job(db, "live", "brand");
  await createInvite(db, { brandUserId: "brand", creatorSlug: await creator(db, "maya"), jobId: "live" }, NOW);
  assert.deepEqual(await sendDueInvites(db, async () => { throw new Error("E_REJECTED"); }, { secret: SECRET }, NOW), { due: 1, sent: 0, failed: 1 });
  const row = await db.prepare("SELECT sent_at, failed_at FROM board_invites").first<{ sent_at: string | null; failed_at: string | null }>();
  assert.equal(row?.sent_at, null); assert.ok(row?.failed_at);
}));

test("the email's settings link turns invites off and back on, and reports the invite once; tampered tokens do nothing", () => withDb(async db => {
  await addUser(db, "brand"); await job(db, "live", "brand");
  const { id } = await createInvite(db, { brandUserId: "brand", creatorSlug: await creator(db, "maya"), jobId: "live" }, NOW);
  const token = await inviteToken(SECRET, id);
  assert.equal(await inviteFor(db, SECRET, `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`), null);
  assert.equal(await inviteFor(db, "another-secret", token), null);
  assert.equal(await setInvitesOffByToken(db, SECRET, `${id}.nope`, true), false);
  assert.deepEqual(await inviteFor(db, SECRET, token), { inviteId: id, company: "Acme", title: "Skincare launch videos", invitesOff: false, reported: false });
  assert.equal(await setInvitesOffByToken(db, SECRET, token, true), true);
  assert.equal((await inviteFor(db, SECRET, token))?.invitesOff, true);
  assert.equal((await sendDueInvites(db, sends().send, { secret: SECRET }, NOW)).due, 0, "a waiting invite isn't sent once invites are off");
  assert.equal(await setInvitesOffByToken(db, SECRET, token, false), true);
  assert.deepEqual(await reportInviteByToken(db, SECRET, token, "spam", NOW.toISOString()), { id: "live", company: "Acme", title: "Skincare launch videos" });
  assert.equal(await reportInviteByToken(db, SECRET, token, "spam"), null, "the admins hear about it once");
  assert.equal((await inviteFor(db, SECRET, token))?.reported, true);
}));

test("a blocked brand can't invite, and its waiting invites are dropped", () => withDb(async db => {
  await addUser(db, "brand"); await job(db, "live", "brand");
  const slug = await creator(db, "maya");
  await createInvite(db, { brandUserId: "brand", creatorSlug: slug, jobId: "live" }, NOW);
  await setInviteBlock(db, "brand", true, "test");
  assert.deepEqual(await invitableListings(db, "brand", "maya", NOW.toISOString()), []);
  await dropStaleInvites(db, NOW);
  assert.equal((await sendDueInvites(db, sends().send, { secret: SECRET }, NOW)).due, 0);
  const [activity] = await inviteActivity(db);
  assert.equal(activity.blocked, true); assert.equal(activity.queued, 0);
  await setInviteBlock(db, "brand", false);
  assert.equal((await inviteActivity(db))[0].blocked, false);
}));

test("Jev reviews a listing after 3 invites and emails admins once about a flag; it never blocks", () => withDb(async db => {
  await addUser(db, "jev-brand-id"); await job(db, "live", "jev-brand-id");
  const states: unknown[] = [];
  let spam = 0.9, fail = false;
  const decider = async (state: unknown) => {
    states.push(state);
    if (fail) throw new Error("timeout");
    return { model: "jev-test", answers: { spam: { type: "noul" as const, noul: spam, confidence: 0.8 }, recommendation: { type: "choice" as const, choice: spam >= 0.5 ? "spam" : "fine", probabilities: {}, confidence: 0.8 } }, cost: 0, inputTokens: 0, latencyMs: 1 };
  };
  const alerts: unknown[] = [];
  const notify = async (alert: unknown) => { alerts.push(alert); };
  for (let i = 0; i < 2; i++) await createInvite(db, { brandUserId: "jev-brand-id", creatorSlug: await creator(db, `c${i}`), jobId: "live" }, NOW);
  assert.equal((await reviewInvites(db, decider, notify, NOW)).candidates, 0, "not before 3");

  await createInvite(db, { brandUserId: "jev-brand-id", creatorSlug: await creator(db, "c2"), jobId: "live" }, NOW);
  assert.deepEqual(await reviewInvites(db, decider, notify, NOW), { candidates: 1, reviewed: 1, flagged: 1, notified: 1 });
  const state = JSON.stringify(states[0]);
  assert.equal(state.includes("@example.com") || state.includes("jev-brand-id") || state.includes("c0 Creator"), false, "no ids, names or addresses go to Jev");
  assert.match(state, /Beauty UGC creator/);
  assert.equal((await reviewInvites(db, decider, notify, NOW)).candidates, 0, "nothing new to review");

  for (let i = 3; i < 6; i++) await createInvite(db, { brandUserId: "jev-brand-id", creatorSlug: await creator(db, `c${i}`), jobId: "live" }, NOW);
  assert.deepEqual(await reviewInvites(db, decider, notify, NOW), { candidates: 1, reviewed: 1, flagged: 1, notified: 0 }, "flagged again, but admins already know");
  assert.equal(alerts.length, 1);

  // Not blocked: invites still go out.
  assert.equal((await sendDueInvites(db, sends().send, { secret: SECRET }, NOW)).sent, 6);

  // A report brings a fresh look; a failed call is retried next run.
  const { id } = (await db.prepare("SELECT id FROM board_invites LIMIT 1").first<{ id: string }>())!;
  await reportInviteByToken(db, SECRET, await inviteToken(SECRET, id), "not_relevant", new Date(NOW.getTime() + 60_000).toISOString());
  fail = true;
  assert.deepEqual(await reviewInvites(db, decider, notify, new Date(NOW.getTime() + 120_000)), { candidates: 1, reviewed: 0, flagged: 0, notified: 0 });
  fail = false; spam = 0.1;
  assert.equal((await reviewInvites(db, decider, notify, new Date(NOW.getTime() + 180_000))).reviewed, 1);
  assert.equal((await inviteActivity(db))[0].flagged, true, "a flag stays until an admin looks");
}));

test("flag alerts: none for an unchanged flag, one for concurrent runs, a new one when it gets more severe, a retry after a failed send", () => withDb(async db => {
  await addUser(db, "alert-brand"); await job(db, "j1", "alert-brand"); await job(db, "j2", "alert-brand");
  let choice = "watch";
  const decider = async () => ({ model: "jev-test", answers: { spam: { type: "noul" as const, noul: 0.7, confidence: 0.8 }, recommendation: { type: "choice" as const, choice, probabilities: {}, confidence: 0.8 } }, cost: 0, inputTokens: 0, latencyMs: 1 });
  const alerts: { jobId: string; recommendation: string | null }[] = [];
  let failNext = false;
  const notify = async (alert: { jobId: string; recommendation: string | null }) => { await new Promise(r => setTimeout(r, 5)); if (failNext) { failNext = false; throw new Error("mail down"); } alerts.push(alert); };
  const invite = async (jobId: string, tag: string) => { for (let i = 0; i < 3; i++) await createInvite(db, { brandUserId: "alert-brand", creatorSlug: await creator(db, `${tag}${i}`), jobId }, NOW); };

  // More invites are simulated by asking for a fresh look.
  const again = () => db.prepare("UPDATE board_invite_reviews SET invites_reviewed=0").run();
  // Failed send: not recorded as delivered, retried on the next run.
  await invite("j1", "a"); failNext = true;
  assert.equal((await reviewInvites(db, decider, notify, NOW)).notified, 0);
  assert.equal((await db.prepare("SELECT notified_at FROM board_invite_reviews WHERE job_id='j1'").first<{ notified_at: string | null }>())?.notified_at, null);
  assert.equal((await reviewInvites(db, decider, notify, NOW)).notified, 1);
  assert.equal(alerts.length, 1);

  // Unchanged result after more invites: no new email.
  await again();
  assert.equal((await reviewInvites(db, decider, notify, NOW)).notified, 0);
  assert.equal(alerts.length, 1);

  // More severe: new alert. Then unchanged again: none.
  choice = "spam"; await again();
  assert.equal((await reviewInvites(db, decider, notify, NOW)).notified, 1);
  await again();
  assert.equal((await reviewInvites(db, decider, notify, NOW)).notified, 0);
  assert.deepEqual(alerts.map(a => a.recommendation), ["watch", "spam"]);

  // Different job: its own alert. Overlapping runs for it send one email.
  await invite("j2", "f");
  await Promise.all([reviewInvites(db, decider, notify, NOW), reviewInvites(db, decider, notify, NOW), reviewInvites(db, decider, notify, NOW)]);
  assert.equal(alerts.filter(a => a.jobId === "j2").length, 1);
}));
