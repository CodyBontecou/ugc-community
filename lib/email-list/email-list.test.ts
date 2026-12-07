import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { accountLists, confirm, normalizeEmail, recordUnsubscribeReason, releaseConfirmation, resubscribe, setAccountList, subscribe, subscriberByToken, unsubscribe } from "./store";
import { currentEdition, digestCreators, sendDigestBatch, upcomingEdition, type DigestSend } from "./digest";
import { isMonday, saveSpotlight, upcomingSpotlights } from "./spotlights";
import { confirmationEmail, creatorsSubject, digestEmail, digestSubject, unsubscribeHeaders } from "./emails";
import { propertiesSchema, SERVER_EVENTS } from "../analytics/model";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => { await db.batch(["email_sends", "email_subscribers", "email_spotlights", "board_jobs", "board_creator_availability", "board_creator_profiles", "users"].map(table => db.prepare(`DELETE FROM ${table}`))); });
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
  assert.deepEqual(await sendDigestBatch(db, send, { postalAddress: "1 Main St", now: MONDAY }), { status: "skipped", list: "jobs", items: 2 });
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
  assert.deepEqual(result, { status: "sent", list: "jobs", edition: "2026-12-07", items: 3, sent: 2, failed: 0, remaining: false });
  assert.deepEqual(messages.map(m => m.to).sort(), ["one@example.com", "two@example.com"], "not pending, unsubscribed, confirmed after the window opened, or the brand list");
  const [first] = messages;
  assert.equal(first.from.email, "jobs@ugc.community");
  assert.equal(first.subject, "3 UGC jobs this week, up to $600");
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
  assert.deepEqual(rejected, { status: "sent", list: "jobs", edition: "2026-12-07", items: 3, sent: 0, failed: 2, remaining: false });
  const sent: string[] = [];
  await sendDigestBatch(db, async message => { sent.push(message.to); return "x"; }, { postalAddress: "1 Main St", now: MONDAY });
  assert.deepEqual(sent, []);
});

test("a Featured listing goes in every Monday email sent while it's featured, even after its first week", async () => {
  await confirmedSubscriber("reader@example.com");
  await addJob("pinned", "2026-11-25T10:00:00Z", { featured_until: "2026-12-09T10:00:00.000Z" });
  await addJob("lapsed", "2026-11-20T10:00:00Z", { featured_until: "2026-12-04T10:00:00.000Z" });
  await addJob("ends-mid-window", "2026-11-23T10:00:00Z", { featured_until: "2026-12-07T14:30:00.000Z" });
  await addJob("n1", "2026-12-02T10:00:00Z");
  await addJob("n2", "2026-12-03T10:00:00Z");
  const messages: Parameters<DigestSend>[0][] = [];
  const result = await sendDigestBatch(db, async message => { messages.push(message); return "x"; }, { postalAddress: "1 Main St", now: MONDAY });
  assert.equal(result.status, "sent");
  const { html } = messages[0];
  assert.ok(html.includes("Job pinned") && html.indexOf("Job pinned") < html.indexOf("Job n1"), "an older featured job leads the email");
  assert.ok(!html.includes("Job lapsed"), "a listing whose featured period ended before the edition is left out");
  assert.ok(html.includes("Job ends-mid-window"), "featured is judged when the edition opens, so every recipient gets the same jobs");
  assert.equal((html.match(/>Featured</g) || []).length, 2, "and both carry the badge, in every batch");
  assert.equal(messages[0].subject, "4 UGC jobs this week, up to $300");
});

async function creator(id: string, options: { searchable?: boolean; status?: string; shared?: boolean; days?: Record<string, string>; timezone?: string; image?: string } = {}) {
  await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status, image) VALUES (?, ?, ?, 1, 0, 0, ?, ?)").bind(id, id, `${id}@example.com`, options.status ?? "active", options.image ?? null).run();
  const profile = { name: `Creator ${id}`, headline: `Skincare UGC creator ${id}`, bio: "I make short, honest product videos for skincare brands.", location: "Austin, TX", niches: "Skincare, beauty", availability: "", instagram: "https://instagram.com/x", tiktok: "", youtube: "", portfolio: "" };
  await db.prepare("INSERT INTO board_creator_profiles (user_id, share_id, profile_json, updated_at, searchable, public_slug) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, `share-${id}`, JSON.stringify(profile), "2026-12-01T00:00:00Z", options.searchable === false ? 0 : 1, `creator-${id}`).run();
  if (options.days) await db.prepare("INSERT INTO board_creator_availability (user_id, timezone, weekly_json, days_json, shared, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, options.timezone ?? "America/Chicago", JSON.stringify(Array(7).fill(null)), JSON.stringify(options.days), options.shared === false ? 0 : 1, "2026-12-01T00:00:00Z").run();
}

test("creator spotlight: needs consent, a Monday and a listed creator; shown at the end of that Monday's jobs email", async () => {
  await creator("maya", { image: "https://cdn.example.com/maya.jpg" });
  await creator("hidden", { searchable: false });
  const now = at("2026-12-05T10:00:00Z"), input = { edition: "2026-12-07", slug: "creator-maya", blurb: "Maya films calm, well-lit skincare routines that brands reuse as ads.", consented: true };
  await assert.rejects(saveSpotlight(db, { ...input, consented: false }, "admin@example.com", now), /agreed to be featured/);
  await assert.rejects(saveSpotlight(db, { ...input, edition: "2026-12-08" }, "admin@example.com", now), /Monday/);
  await assert.rejects(saveSpotlight(db, { ...input, edition: "2026-11-30" }, "admin@example.com", now), /passed/);
  await assert.rejects(saveSpotlight(db, { ...input, slug: "creator-hidden" }, "admin@example.com", now), /directory/);
  assert.equal(await saveSpotlight(db, input, "admin@example.com", now), "2026-12-07");
  assert.deepEqual((await upcomingSpotlights(db, "2026-12-07")).map(item => [item.name, item.listed]), [["Creator maya", true]]);
  assert.ok(isMonday("2026-12-07") && !isMonday("2026-12-08") && !isMonday("2026-02-30"));

  await confirmedSubscriber("reader@example.com");
  for (const id of ["j1", "j2", "j3"]) await addJob(id, "2026-12-04T10:00:00Z");
  const messages: Parameters<DigestSend>[0][] = [];
  const send: DigestSend = async message => { messages.push(message); return "x"; };
  await sendDigestBatch(db, send, { postalAddress: "1 Main St", now: MONDAY });
  const [{ html, text }] = messages;
  assert.ok(html.includes("Creator spotlight") && html.includes("Creator maya") && html.includes("/ugc-creators/creator-maya?") && html.includes("https://cdn.example.com/maya.jpg"));
  assert.ok(html.indexOf("See All Open Jobs") < html.indexOf("Creator spotlight"), "after the jobs");
  assert.ok(text.includes("CREATOR SPOTLIGHT: Creator maya"));
  assert.ok(!html.includes("maya@example.com"), "never the creator's email");

  // Leaving the directory takes them out of the email.
  await db.prepare("DELETE FROM email_sends").run();
  await db.prepare("UPDATE board_creator_profiles SET searchable=0 WHERE user_id='maya'").run();
  await sendDigestBatch(db, send, { postalAddress: "1 Main St", now: MONDAY });
  assert.ok(!messages[1].html.includes("Creator spotlight"));
});

test("brands' email: listed creators sharing a calendar with open days in the week ahead, soonest first", async () => {
  await creator("soon", { days: { "2026-12-07": "open", "2026-12-08": "limited" } });
  await creator("later", { days: { "2026-12-11": "open", "2026-12-12": "booked" } });
  await creator("busy", { days: { "2026-12-08": "booked", "2026-12-09": "away" } });
  await creator("next-week", { days: { "2026-12-14": "open" } });
  await creator("private", { shared: false, days: { "2026-12-08": "open" } });
  await creator("unlisted", { searchable: false, days: { "2026-12-08": "open" } });
  await creator("suspended", { status: "suspended", days: { "2026-12-08": "open" } });
  await creator("tokyo", { timezone: "Asia/Tokyo", days: { "2026-12-08": "open", "2026-12-14": "open" } });
  const found = await digestCreators(db, at("2026-12-07T14:00:00Z"));
  assert.deepEqual(found.map(item => [item.slug, item.openDays]), [
    ["creator-soon", ["2026-12-07", "2026-12-08"]],
    ["creator-tokyo", ["2026-12-08"]],
    ["creator-later", ["2026-12-11"]],
  ], "booked/away-only, next week, private calendars, unlisted and suspended creators are left out; days are in the creator's zone (Tokyo starts on the 8th)");

  const brand = await subscribe(db, { email: "brand@example.com", list: "creators", source: "posted", account: { id: "b", email: "brand@example.com", emailVerified: true } }, at("2026-12-01T10:00:00Z"));
  assert.equal(brand.kind, "subscribed");
  await confirmedSubscriber("creator-reader@example.com");
  const messages: Parameters<DigestSend>[0][] = [];
  const result = await sendDigestBatch(db, async message => { messages.push(message); return "x"; }, { list: "creators", postalAddress: "1 Main St", now: MONDAY });
  assert.deepEqual(result, { status: "sent", list: "creators", edition: "2026-12-07", items: 3, sent: 1, failed: 0, remaining: false });
  assert.deepEqual(messages.map(m => m.to), ["brand@example.com"], "only the brand list");
  const [message] = messages;
  assert.equal(message.subject, "3 UGC creators open to work this week");
  assert.ok(message.html.includes("Creator soon") && message.html.includes("Open Mon, Dec 7, Tue, Dec 8") && message.html.includes("/ugc-creators/creator-soon?utm_source=email"));
  assert.ok(!message.html.includes("booked") && !message.html.includes("@example.com"), "no booked days or creator emails");
  assert.ok(message.headers["List-Unsubscribe"].includes("/api/email/unsubscribe?token="));

  await db.prepare("DELETE FROM board_creator_availability WHERE user_id IN ('later','tokyo')").run();
  await db.prepare("DELETE FROM email_sends").run();
  assert.deepEqual(await sendDigestBatch(db, async () => "x", { list: "creators", postalAddress: "1 Main St", now: MONDAY }), { status: "skipped", list: "creators", items: 1 });
  assert.equal(creatorsSubject([{} as never]), "1 UGC creator open to work this week");
});

test("the admin preview plans the next edition: this Monday until its window closes, then the following one", () => {
  assert.equal(upcomingEdition(at("2026-12-05T10:00:00Z")).edition, "2026-12-07");
  assert.equal(upcomingEdition(at("2026-12-07T10:00:00Z")).edition, "2026-12-07");
  assert.equal(upcomingEdition(MONDAY).edition, "2026-12-07");
  assert.equal(upcomingEdition(at("2026-12-08T14:00:00Z")).edition, "2026-12-14");
});

test("email content: confirmation copy, subject and unsubscribe headers", () => {
  const confirmation = confirmationEmail("jobs", "https://ugc.community/api/email/confirm?token=abc");
  assert.equal(confirmation.subject, "Confirm your Monday jobs email");
  assert.ok(confirmation.text.includes("https://ugc.community/api/email/confirm?token=abc"));
  assert.equal(confirmationEmail("creators", "https://x").subject, "Confirm your weekly list of available creators");
  assert.equal(digestSubject([{ cash_amount: null } as never, { cash_amount: 0 } as never]), "2 UGC jobs this week");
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

test("digest links say whether the row was the featured slot, for featured-click counts", () => {
  const base = { title: "T", company: "C", deliverables: "", compensation_type: "cash", compensation_text: "$100", closing_at: null };
  const { html, text } = digestEmail({ jobs: [{ ...base, id: "paid", featured_until: "2026-12-20T00:00:00Z" }, { ...base, id: "plain" }], edition: "2026-12-07", now: MONDAY, unsubscribeUrl: "https://u", preferencesUrl: "https://p", signedUpAt: "2026-12-01T10:00:00Z", postalAddress: "1 Main St" });
  for (const body of [html.replaceAll("&amp;", "&"), text]) {
    assert.match(body, /\/jobs\/paid\?utm_source=email&utm_medium=email&utm_campaign=monday-jobs&utm_content=featured/);
    assert.match(body, /\/jobs\/plain\?utm_source=email&utm_medium=email&utm_campaign=monday-jobs&utm_content=listing/);
  }
});
