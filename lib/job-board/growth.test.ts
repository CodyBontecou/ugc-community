import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { structuredInput } from "./fixtures/structured-submission";
import { structuredSubmissionSchema } from "./structured";
import { reviewJob, submitStructuredJob, jobTags } from "./store";
import { applyJobBoardMigrations, jobBoardMigrations } from "./test-migrations";
import { boardFilterCounts, listBoardJobs } from "./search";
import { perVideoUsd } from "./pay";
import { postedAgo } from "./freshness";
import { activateUpgrades, markUpgradeRefunded, recordUpgradePayment, refundUnusableUpgrades, runAutoBumps, upgradeableJob, UpgradeUnavailable } from "./upgrades";
import { alertInputSchema, alertMatches, alertToken, createAlert, describeAlert, digestEmail, manageAlerts, markConfirmationSent, sendDueAlerts, verifyAlertToken, type Alert, type AlertMessage, MAX_ALERTS_PER_EMAIL } from "./alerts";
import { refundRejectedFeatured } from "./featured";
import { reportJob, resolveJobReports, AUTO_PAUSE_REPORTS } from "./job-reports";
import { isSaved, saveJob, savedJobs, unsaveJob } from "./saved";
import { companyPage, companySlug, fillCompanySlugs } from "./companies";
import { oauth1Header, postNewListings, postText } from "./social";
import { rssDocument } from "./rss";
import type { BoardJob } from "./model";
import { parseTags } from "./tags";
import { createHmac } from "node:crypto";

let mf: Miniflare, db: D1Database;
before(async () => {
  mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
  await applyJobBoardMigrations(db);
});
after(async () => { await mf.dispose(); });

const SECRET = "test-secret-for-alert-links";
const owner = (n: string) => ({ id: `owner-${n}`, email: `hiring-${n}@glowlab.com` });
const ok = async () => "ok" as const;
async function submit(n: string, overrides: Record<string, unknown> = {}) {
  return submitStructuredJob(db, structuredSubmissionSchema.parse(structuredInput({ contactEmail: owner(n).email, ...overrides })), owner(n), ok);
}
async function publish(id: string, now = new Date().toISOString()) {
  const job = (await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>())!;
  await reviewJob(db, {
    id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables,
    eligibility: job.eligibility, usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at,
    campaignKey: `campaign-${id}`, notes: "", verified: true,
  });
  if (now) await db.prepare("UPDATE board_jobs SET published_at=? WHERE id=?").bind(now, id).run();
}
const filters = { q: "", pay: "", page: 1 };

test("per-video pay puts guaranteed pay in comparable dollars, and nothing else", () => {
  const terms = { unit: "per_campaign", currency: "USD", per: "campaign", videos: 4 };
  assert.equal(perVideoUsd("cash", 400, terms), 100);
  assert.equal(perVideoUsd("cash", 100, { ...terms, unit: "per_video", currency: "GBP" }), 127);
  assert.equal(perVideoUsd("cash", 400, { ...terms, unit: "per_month" }), null, "a monthly rate for a campaign total can't be split");
  assert.equal(perVideoUsd("affiliate", 400, terms), null);
  assert.equal(perVideoUsd("mixed", 0, terms), null);
  assert.equal(postedAgo("2026-12-05T00:00:00Z", Date.parse("2026-12-05T20:00:00Z")), "today");
  assert.equal(postedAgo("2026-12-02T00:00:00Z", Date.parse("2026-12-05T20:00:00Z")), "3d ago");
});

test("migration 0020 backfills tags and per-video pay from structured terms", async () => {
  const local = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('test')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const legacy = (await local.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    const names = await jobBoardMigrations();
    const at = names.indexOf("0020_job_board_growth.sql");
    await applyJobBoardMigrations(legacy, names.slice(0, at));
    const terms = JSON.stringify({ pay: { unit: "per_campaign", currency: "EUR" }, deliverables: { per: "campaign", videos: 2, platforms: ["tiktok", "other"] }, eligibility: { worldwide: true } });
    await legacy.prepare(`INSERT INTO board_jobs (id, status, company, title, description, compensation_type, cash_amount, submission_terms, created_at, updated_at)
      VALUES ('old', 'published', 'Brand', 'Role', 'Brief', 'cash', 200, ?, 'x', 'x')`).bind(terms).run();
    await applyJobBoardMigrations(legacy, names.slice(at));
    const row = await legacy.prepare("SELECT pay_per_video_usd FROM board_jobs WHERE id='old'").first<{ pay_per_video_usd: number }>();
    assert.equal(row?.pay_per_video_usd, perVideoUsd("cash", 200, { unit: "per_campaign", currency: "EUR", per: "campaign", videos: 2 }));
    const tags = await legacy.prepare("SELECT tag FROM board_job_tags WHERE job_id='old' ORDER BY tag").all<{ tag: string }>();
    assert.deepEqual(tags.results.map(t => t.tag), ["tiktok", "worldwide"]);
  } finally { await local.dispose(); }
});

test("a submission is tagged and priced, and the feed filters and sorts by both", async () => {
  const cheap = await submit("a", { title: "Cheap serum video", niches: ["beauty"], pay: { ...structuredInput().pay, amount: 60 } });
  const rich = await submit("b", { title: "Premium gadget video", niches: ["tech", "apps"], deliverables: { ...structuredInput().deliverables, platforms: ["youtube"] }, eligibility: { ...structuredInput().eligibility, worldwide: true, countries: [] }, pay: { ...structuredInput().pay, amount: 600 } });
  assert.deepEqual(await jobTags(db, cheap), ["tiktok", "instagram", "beauty"]);
  assert.deepEqual(await jobTags(db, rich), ["youtube", "tech", "apps", "worldwide"]);
  await publish(cheap, "2026-12-04T00:00:00.000Z");
  await publish(rich, "2026-12-01T00:00:00.000Z");
  const ids = (result: Awaited<ReturnType<typeof listBoardJobs>>) => result.jobs.map(job => job.id).filter(id => [cheap, rich].includes(id));
  assert.deepEqual(ids(await listBoardJobs(db, { ...filters, tag: "beauty" })), [cheap]);
  assert.deepEqual(ids(await listBoardJobs(db, { ...filters, tag: "worldwide" })), [rich]);
  assert.deepEqual(ids(await listBoardJobs(db, { ...filters, minPay: 250 })), [rich]);
  assert.deepEqual(ids(await listBoardJobs(db, { ...filters, maxPay: 249 })), [cheap], "a maximum leaves out pricier listings");
  assert.deepEqual(ids(await listBoardJobs(db, { ...filters, minPay: 1, maxPay: 10 })), [], "a range can match nothing");
  assert.deepEqual(ids(await listBoardJobs(db, filters)), [cheap, rich], "newest first by default");
  assert.deepEqual(ids(await listBoardJobs(db, { ...filters, sort: "pay" })), [rich, cheap], "highest pay first");
  assert.equal((await listBoardJobs(db, { ...filters, tag: "not-a-tag" })).total, (await listBoardJobs(db, filters)).total, "unknown tags are ignored");
  const counts = await boardFilterCounts(db);
  assert.equal(counts.tags.beauty, 1);
  assert.equal(counts.tags.tech, 1);
  const [first] = (await listBoardJobs(db, { ...filters, tag: "tech" })).jobs;
  assert.deepEqual(parseTags(first.tags), ["youtube", "tech", "apps", "worldwide"]);
  assert.equal(first.company_slug, "glow-lab");
  assert.equal(first.view_count, undefined, "view counts are not public");
});

test("review can retag a listing and keeps the comparable pay in step with corrected pay", async () => {
  const id = await submit("c", { niches: ["food"] });
  await publish(id);
  const job = (await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>())!;
  await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: "Glow Lab Kitchen", title: job.title, description: job.description,
    compensationType: "cash", compensationText: "USD 900 per video", cashAmount: 900, deliverables: job.deliverables, eligibility: job.eligibility,
    usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at, campaignKey: `campaign-${id}`, notes: "", verified: true, tags: ["pets", "nonsense"] });
  assert.deepEqual(await jobTags(db, id), ["pets"]);
  const updated = await db.prepare("SELECT pay_per_video_usd, company_slug FROM board_jobs WHERE id=?").bind(id).first<{ pay_per_video_usd: number; company_slug: string }>();
  assert.equal(updated?.pay_per_video_usd, 900);
  assert.equal(updated?.company_slug, "glow-lab-kitchen");
});

test("add-ons wait for publication, refund duplicates and rejected listings, and auto-bump weekly", async () => {
  const id = await submit("d");
  const session = (checkout: string, kind: string) => ({ id: checkout, payment_status: "paid", payment_intent: `pi_${checkout}`, metadata: { kind: "listing_upgrade", upgrade: kind, job_id: id }, amount_total: 2900 });
  assert.deepEqual(await recordUpgradePayment(db, session("cs_1", "highlight")), { handled: true, jobId: id, refund: null });
  assert.deepEqual(await recordUpgradePayment(db, session("cs_1", "highlight")), { handled: true, jobId: id, refund: null }, "a retried webhook changes nothing");
  assert.equal((await recordUpgradePayment(db, session("cs_2", "highlight"))).refund, "pi_cs_2", "a second highlight from another tab is refunded");
  // The Stripe refund failed, so the webhook errored and Stripe retries it: the refund is still owed.
  assert.equal((await recordUpgradePayment(db, session("cs_2", "highlight"))).refund, "pi_cs_2", "a refund that failed is asked for again");
  await markUpgradeRefunded(db, "cs_2");
  assert.equal((await recordUpgradePayment(db, session("cs_2", "highlight"))).refund, null, "and not after it succeeded");
  await assert.rejects(() => upgradeableJob(db, id, owner("d").id, "highlight"), UpgradeUnavailable);
  await assert.rejects(() => upgradeableJob(db, id, "someone-else", "bump"), /not found/);
  let row = await db.prepare("SELECT highlight_until FROM board_jobs WHERE id=?").bind(id).first<{ highlight_until: string | null }>();
  assert.equal(row?.highlight_until, null, "nothing shows before review");

  await publish(id, "2026-11-01T00:00:00.000Z");
  row = await db.prepare("SELECT highlight_until FROM board_jobs WHERE id=?").bind(id).first<{ highlight_until: string | null }>();
  assert.ok(row?.highlight_until && row.highlight_until > new Date().toISOString(), "the window starts at publication");

  const now = new Date().toISOString();
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(new Date(Date.now() + 60 * 86400_000).toISOString(), id).run();
  await recordUpgradePayment(db, session("cs_3", "bump"), now);
  const bumped = await db.prepare("SELECT bumped_at, bump_until FROM board_jobs WHERE id=?").bind(id).first<{ bumped_at: string; bump_until: string }>();
  assert.equal(bumped?.bumped_at, now, "a bump bought for a live listing puts it on top straight away");
  assert.equal(await runAutoBumps(db, now), 0, "not due again for a week");
  const week = new Date(Date.parse(now) + 7 * 86400_000 + 60_000).toISOString();
  assert.ok(await runAutoBumps(db, week) >= 1);

  // A rejected listing's add-ons are refunded through Stripe and their windows cleared.
  const rejected = await submit("e");
  await recordUpgradePayment(db, { ...session("cs_4", "highlight"), metadata: { kind: "listing_upgrade", upgrade: "highlight", job_id: rejected } });
  await db.prepare("UPDATE board_jobs SET status='rejected' WHERE id=?").bind(rejected).run();
  const calls: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => { calls.push(`${url} ${init.body}`); return new Response(JSON.stringify({ id: "re_1", status: "succeeded" })); }) as unknown as typeof fetch;
  assert.equal((await refundUnusableUpgrades(db, "sk_test", fetcher)).length, 1);
  assert.match(calls[0], /refunds payment_intent=pi_cs_4/);
  assert.equal((await refundUnusableUpgrades(db, "sk_test", fetcher)).length, 0, "refunded once");
  await activateUpgrades(db, rejected);
  assert.equal((await db.prepare("SELECT highlight_until FROM board_jobs WHERE id=?").bind(rejected).first<{ highlight_until: string | null }>())?.highlight_until, null);
});

test("alerts need confirmation, sign their links, and send each new job once", async () => {
  const input = { email: "creator@example.com", q: "", pay: "" as const, tag: "parenting" as const, minPay: null, maxPay: null, frequency: "daily" as const };
  const created = await createAlert(db, input, null, "2026-12-01T00:00:00.000Z");
  assert.equal(created.status, "confirm");
  const alert = (created as { alert: Alert }).alert;
  await markConfirmationSent(db, alert.id, "2026-12-01T00:00:00.000Z");
  assert.equal((await createAlert(db, input, null, "2026-12-01T00:10:00.000Z")).status, "limited", "no second confirmation within the hour");
  const token = await alertToken(SECRET, alert.id);
  assert.equal(await verifyAlertToken(SECRET, token), alert.id);
  assert.equal(await verifyAlertToken(SECRET, token.replace(/.$/, c => c === "A" ? "B" : "A")), null, "a tampered link is refused");
  assert.equal(await verifyAlertToken("other-secret", token), null);

  const mail: AlertMessage[] = [];
  const mailer = { send: async (message: AlertMessage) => { mail.push(message); } };
  await sendDueAlerts(db, mailer, SECRET, { postalAddress: "1 Main St", now: "2026-12-03T00:00:00.000Z" });
  assert.equal(mail.length, 0, "unconfirmed alerts send nothing");
  assert.ok(await manageAlerts(db, SECRET, token, "confirm", undefined, "2026-12-01T01:00:00.000Z"));

  const id = await submit("f", { title: "Lip oil reels", niches: ["parenting"] });
  await publish(id, "2026-12-01T12:00:00.000Z");
  await sendDueAlerts(db, mailer, SECRET, { postalAddress: "1 Main St", now: "2026-12-02T02:00:00.000Z" });
  assert.equal(mail.length, 1);
  assert.equal(mail[0].to, "creator@example.com");
  assert.match(mail[0].subject, /Lip oil reels/);
  assert.equal(mail[0].from.email, "jobs@ugc.community");
  assert.equal(mail[0].headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.match(mail[0].headers["List-Unsubscribe"], /^<https:\/\/ugc\.community\/api\/job-board\/alerts\/manage\?token=.+&action=unsubscribe>$/);
  assert.ok(mail[0].html.includes("1 Main St") && mail[0].text.includes("1 Main St"), "the postal address is in the footer");
  await sendDueAlerts(db, mailer, SECRET, { postalAddress: "1 Main St", now: "2026-12-03T03:00:00.000Z" });
  assert.equal(mail.length, 1, "the same job isn't sent twice");

  const signedIn = await createAlert(db, { ...input, email: "Me@Example.com".toLowerCase(), tag: "" }, { userId: "u1", email: "me@example.com" });
  assert.equal(signedIn.status, "active", "a signed-in person's own address needs no confirmation");
  assert.ok(await manageAlerts(db, SECRET, token, "unsubscribe_all"));
  await sendDueAlerts(db, mailer, SECRET, { postalAddress: "1 Main St", now: "2026-12-10T00:00:00.000Z" });
  assert.ok(mail.every(message => message.to !== "creator@example.com" || message === mail[0]), "unsubscribed alerts stop");

  const digest = digestEmail({ ...alert, q: "<script>" }, [{ id: "j1", title: "A & B", company: "C", compensation_text: "USD 1", compensation_type: "cash" } as BoardJob], token, { postalAddress: "1 Main St" });
  assert.ok(!digest.html.includes("<script>") && digest.html.includes("A &amp; B") && digest.html.includes(encodeURIComponent(token)));
});

test("alert emails wait for a postal address, stop on rate limits, and never retry a rejected send", async () => {
  const id = await submit("alert-mail", { title: "Serum reels", niches: ["beauty"] });
  await publish(id, "2026-12-01T12:00:00.000Z");
  const input = { email: "beauty@example.com", q: "", pay: "" as const, tag: "beauty" as const, minPay: null, maxPay: null, frequency: "daily" as const };
  const own = await createAlert(db, input, { userId: "u-beauty", email: "beauty@example.com" }, "2026-12-01T00:00:00.000Z");
  assert.equal(own.status, "active");
  const ok = { send: async () => "x" };
  assert.deepEqual(await sendDueAlerts(db, ok, SECRET, { postalAddress: "", now: "2026-12-02T02:00:00.000Z" }), { status: "no-postal-address", checked: 0, sent: 0, failed: 0 });
  const fail = (code: string) => ({ send: async () => { throw Object.assign(new Error("no"), { code }); } });
  const throttled = await sendDueAlerts(db, fail("E_RATE_LIMIT_EXCEEDED"), SECRET, { postalAddress: "1 Main St", now: "2026-12-02T02:00:00.000Z" });
  assert.equal(throttled.status, "throttled");
  const rejected = await sendDueAlerts(db, fail("E_RECIPIENT_SUPPRESSED"), SECRET, { postalAddress: "1 Main St", now: "2026-12-02T02:10:00.000Z" });
  assert.equal(rejected.failed, 1);
  const later = await sendDueAlerts(db, ok, SECRET, { postalAddress: "1 Main St", now: "2026-12-02T02:20:00.000Z" });
  assert.equal(later.checked, 0, "a rejected alert waits for its next day instead of retrying every run");
});

test("reports count once per reporter and send a listing back to review after three", async () => {
  const id = await submit("g");
  await publish(id);
  await assert.rejects(() => reportJob(db, { jobId: id, reporterKey: "user:owner-g", reporterUserId: owner("g").id, reason: "scam", details: "" }), /your own/);
  const first = await reportJob(db, { jobId: id, reporterKey: "ip:1", reporterUserId: null, reason: "scam", details: "Asked for a fee" });
  assert.deepEqual([first.firstReport, first.openReports, first.paused], [true, 1, false]);
  assert.equal((await reportJob(db, { jobId: id, reporterKey: "ip:1", reporterUserId: null, reason: "scam", details: "" })).openReports, 1, "same reporter counts once");
  await reportJob(db, { jobId: id, reporterKey: "ip:2", reporterUserId: null, reason: "payment", details: "" });
  const third = await reportJob(db, { jobId: id, reporterKey: "ip:3", reporterUserId: null, reason: "broken_link", details: "" });
  assert.equal(third.openReports, AUTO_PAUSE_REPORTS);
  assert.ok(third.paused);
  assert.equal((await db.prepare("SELECT status FROM board_jobs WHERE id=?").bind(id).first<{ status: string }>())?.status, "pending_review");
  await assert.rejects(() => reportJob(db, { jobId: id, reporterKey: "ip:4", reporterUserId: null, reason: "scam", details: "" }), /isn’t on the board/);
});

test("saved jobs: live listings only, closed ones stay marked closed", async () => {
  const id = await submit("h");
  assert.equal(await saveJob(db, "creator-1", id), false, "a listing in review can't be saved");
  await publish(id);
  assert.equal(await saveJob(db, "creator-1", id), true);
  assert.ok(await isSaved(db, "creator-1", id));
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id=?").bind(id).run();
  const [saved] = await savedJobs(db, "creator-1");
  assert.equal(saved.id, id);
  assert.equal(saved.open, 0);
  await unsaveJob(db, "creator-1", id);
  assert.equal((await savedJobs(db, "creator-1")).length, 0);
});

test("company pages group a brand's published listings and keep closed ones as history", async () => {
  assert.equal(companySlug("Glow Lab Co."), "glow-lab-co");
  assert.equal(companySlug("Café & Crème"), "cafe-and-creme");
  assert.equal(companySlug("!!!"), null);
  await db.prepare("INSERT INTO board_jobs (id, status, company, title, description, created_at, updated_at, published_at) VALUES ('legacy-co', 'closed', 'Nova Labs', 'Old brief', 'x', 'x', 'x', '2026-06-01T00:00:00.000Z')").run();
  assert.ok(await fillCompanySlugs(db) >= 1);
  const id = await submit("i", { company: "Nova Labs" });
  await publish(id);
  const page = await companyPage(db, "nova-labs");
  assert.equal(page?.open.length, 1);
  assert.deepEqual(page?.past.map(job => job.title), ["Old brief"]);
  assert.equal(page?.totalPublished, 2);
  assert.equal(await companyPage(db, "nobody-here"), null);
  assert.equal(await companyPage(db, "../etc"), null);
});

test("social posts go out once per channel and retry failures a few times", async () => {
  const id = await submit("j", { title: "Social test brief", niches: ["fitness"] });
  await publish(id);
  const env = { DISCORD_JOBS_WEBHOOK_URL: "https://discord.example/webhook/secret-token" };
  let fail = true;
  const bodies: string[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    if (fail) return new Response("nope secret-token", { status: 500 });
    bodies.push(String(init.body));
    return new Response(JSON.stringify({ id: "m1" }));
  }) as unknown as typeof fetch;
  await postNewListings(db, env, new Date().toISOString(), fetcher);
  const failed = await db.prepare("SELECT attempts, last_error FROM board_social_posts WHERE job_id=?").bind(id).first<{ attempts: number; last_error: string }>();
  assert.equal(failed?.attempts, 1);
  assert.ok(!failed?.last_error.includes("secret-token"), "secrets are masked in stored errors");
  fail = false;
  await postNewListings(db, env, new Date().toISOString(), fetcher);
  await postNewListings(db, env, new Date().toISOString(), fetcher);
  assert.equal(bodies.filter(body => body.includes("Social test brief")).length, 1, "posted once");
  assert.match(bodies.find(body => body.includes("Social test brief"))!, /utm_source=discord/);
  assert.deepEqual(await postNewListings(db, {}, new Date().toISOString(), fetcher), { posted: 0, failed: 0 }, "no channels configured");
  assert.match(postText({ id, title: "T", company: "C", compensation_text: "USD 50 per video", compensation_type: "cash", tags: "tiktok,fitness" }), /#TikTok #Fitness #UGC/);
});

test("OAuth 1.0a header is signed over the sorted oauth parameters (HMAC-SHA1)", async () => {
  const keys = { consumerKey: "ck", consumerSecret: "cs secret", token: "tok", tokenSecret: "ts!" };
  const header = await oauth1Header("POST", "https://api.x.com/2/tweets", keys, "nonce123", 1318622958);
  // Independent signature with node:crypto, per RFC 5849: percent-encoded method, URL and sorted parameters.
  const params = "oauth_consumer_key=ck&oauth_nonce=nonce123&oauth_signature_method=HMAC-SHA1&oauth_timestamp=1318622958&oauth_token=tok&oauth_version=1.0";
  const base = `POST&${encodeURIComponent("https://api.x.com/2/tweets")}&${encodeURIComponent(params)}`;
  const expected = createHmac("sha1", "cs%20secret&ts%21").update(base).digest("base64");
  assert.ok(header.startsWith('OAuth oauth_consumer_key="ck", oauth_nonce="nonce123"'));
  assert.ok(header.includes(`oauth_signature="${encodeURIComponent(expected)}"`), header);
});

test("RSS escapes listing text and links each job", () => {
  const xml = rssDocument([{ id: "j-1", title: "Serum <b>video</b>", company: "Glow & Co", description: "Brief", compensation_text: "USD 100 per video", compensation_type: "cash", published_at: "2026-12-01T00:00:00.000Z", tags: "tiktok,beauty" } as BoardJob], { q: "", pay: "cash", tag: "tiktok", minPay: null });
  assert.match(xml, /<title>Serum &lt;b&gt;video&lt;\/b&gt; at Glow &amp; Co<\/title>/);
  assert.match(xml, /<link>https:\/\/ugc.community\/jobs\/j-1<\/link>/);
  assert.match(xml, /<category>TikTok<\/category><category>Beauty &amp; skincare<\/category>/);
  assert.match(xml, /jobs.rss\?pay=cash&amp;tag=tiktok/);
});

test("refunds the sweep owes: failed refunds, and add-ons or features of listings that never went live", async () => {
  const calls: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => { calls.push(`${url} ${init.body}`); return new Response(JSON.stringify({ id: "re_x", status: "succeeded" })); }) as unknown as typeof fetch;
  const failing = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
  const paid = (id: string, checkout: string, kind = "highlight") => ({ id: checkout, payment_status: "paid", payment_intent: `pi_${checkout}`, metadata: { kind: "listing_upgrade", upgrade: kind, job_id: id }, amount_total: 2900 });

  // Paid for a listing that has meanwhile closed: owed at once. The first refund attempt fails, the sweep sends it.
  const closed = await submit("s1");
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id=?").bind(closed).run();
  assert.equal((await recordUpgradePayment(db, paid(closed, "cs_s1"))).refund, "pi_cs_s1");
  await assert.rejects(() => refundUnusableUpgrades(db, "sk_test", failing, closed));
  assert.deepEqual(await refundUnusableUpgrades(db, "sk_test", fetcher, closed), ["cs_s1"]);
  assert.deepEqual(await refundUnusableUpgrades(db, "sk_test", fetcher, closed), [], "refunded once");

  // Bought while in review, and the listing expired before anyone published it.
  const expired = await submit("s2");
  assert.equal((await recordUpgradePayment(db, paid(expired, "cs_s2", "bump"))).refund, null);
  assert.deepEqual(await refundUnusableUpgrades(db, "sk_test", fetcher, expired), [], "still waiting for review");
  await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind("2026-01-01T00:00:00.000Z", expired).run();
  assert.deepEqual(await refundUnusableUpgrades(db, "sk_test", fetcher, expired), ["cs_s2"]);

  // A live listing that later closes keeps what it used.
  const used = await submit("s3");
  await recordUpgradePayment(db, paid(used, "cs_s3"));
  await publish(used);
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id=?").bind(used).run();
  assert.deepEqual(await refundUnusableUpgrades(db, "sk_test", fetcher, used), []);

  // Featured follows the same rule: closed before publication is refunded, closed after it is not.
  const featured = async (n: string) => {
    const id = await submit(n);
    await db.prepare("UPDATE board_jobs SET featured_paid_at='2026-12-01T00:00:00.000Z', featured_payment_intent=? WHERE id=?").bind(`pi_f_${n}`, id).run();
    return id;
  };
  const neverLive = await featured("s4"), wasLive = await featured("s5");
  await publish(wasLive);
  await db.prepare("UPDATE board_jobs SET status='closed' WHERE id IN (?, ?)").bind(neverLive, wasLive).run();
  assert.deepEqual(await refundRejectedFeatured(db, "sk_test", fetcher, neverLive), [neverLive]);
  assert.deepEqual(await refundRejectedFeatured(db, "sk_test", fetcher, wasLive), []);
});

test("reports never pull a paid listing, and the same people can't pull a republished one", async () => {
  const report = (id: string, key: string) => reportJob(db, { jobId: id, reporterKey: key, reporterUserId: null, reason: "scam", details: "" });
  const paid = await submit("r1");
  await publish(paid);
  await db.prepare("UPDATE board_jobs SET highlight_until=? WHERE id=?").bind(new Date(Date.now() + 86400_000).toISOString(), paid).run();
  await report(paid, "ip:a"); await report(paid, "ip:b");
  const third = await report(paid, "ip:c");
  assert.deepEqual([third.paused, third.paid, third.reachedThreshold], [false, true, true], "stays live, admins are told");
  assert.equal((await db.prepare("SELECT status FROM board_jobs WHERE id=?").bind(paid).first<{ status: string }>())?.status, "published");
  assert.equal((await report(paid, "ip:d")).reachedThreshold, false, "admins are told once");

  const plain = await submit("r2");
  await publish(plain);
  for (const key of ["ip:a", "ip:b"]) await report(plain, key);
  assert.ok((await report(plain, "ip:c")).paused);
  await resolveJobReports(db, plain, "dismissed");
  await publish(plain);
  for (const key of ["ip:a", "ip:b", "ip:c"]) {
    const again = await report(plain, key);
    assert.equal(again.paused, false);
    assert.equal(again.openReports, 0, "an earlier reporter isn't counted again");
  }
});

test("alerts: unconfirmed ones don't fill an address's quota, and confirming past it is refused", async () => {
  const base = { email: "quota@example.com", q: "", pay: "" as const, minPay: null, maxPay: null, frequency: "daily" as const };
  const tags = ["tiktok", "instagram", "youtube", "beauty", "tech", "apps", "food", "pets", "parenting", "fitness", "fashion", "travel", "gaming", "home"] as const;
  // A stranger asks for alerts on this address: a few confirmation emails, but the owner's quota is untouched.
  const strangers: Alert[] = [];
  for (const tag of tags.slice(0, 3)) {
    const result = await createAlert(db, { ...base, tag: tag as never }, null, "2026-12-01T00:00:00.000Z");
    if (result.status === "confirm") strangers.push(result.alert);
  }
  assert.equal(strangers.length, 3);
  const owner = { userId: "quota-owner", email: "quota@example.com" };
  for (const tag of tags.slice(3, 3 + MAX_ALERTS_PER_EMAIL)) assert.equal((await createAlert(db, { ...base, tag: tag as never }, owner)).status, "active");
  assert.equal((await createAlert(db, { ...base, tag: "" }, owner)).status, "limited", "the owner's own quota still applies");
  assert.equal(await manageAlerts(db, SECRET, await alertToken(SECRET, strangers[0].id), "confirm"), "limit", "confirming past the quota is refused");
});

test("older listings without structured terms get their comparable pay from review, and keep it", async () => {
  const id = await submit("p1");
  await db.prepare("UPDATE board_jobs SET submission_terms=NULL, pay_per_video_usd=NULL WHERE id=?").bind(id).run();
  const review = async (extra: Record<string, unknown>) => {
    const job = (await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>())!;
    await reviewJob(db, { id, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
      compensationType: "cash", compensationText: "USD 300 for 2 videos", cashAmount: 300, deliverables: job.deliverables, eligibility: job.eligibility,
      usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at, campaignKey: `campaign-${id}`, notes: "", verified: true, ...extra });
    return (await db.prepare("SELECT pay_per_video_usd FROM board_jobs WHERE id=?").bind(id).first<{ pay_per_video_usd: number | null }>())?.pay_per_video_usd;
  };
  assert.equal(await review({ payPerVideoUsd: 150 }), 150, "set by the reviewer");
  assert.equal(await review({}), 150, "a later review that doesn't send it keeps it");
  assert.deepEqual((await listBoardJobs(db, { ...filters, minPay: 100 })).jobs.some(job => job.id === id), true, "the min-pay filter now finds it");
  assert.equal(await review({ payPerVideoUsd: null }), null, "cleared");
  assert.equal(await review({ payPerVideoUsd: 120, compensationType: "affiliate", cashAmount: null }), null, "only guaranteed pay counts");

  // A structured listing works it out from its terms and ignores a sent figure.
  const structured = await submit("p2");
  const before = (await db.prepare("SELECT pay_per_video_usd FROM board_jobs WHERE id=?").bind(structured).first<{ pay_per_video_usd: number }>())?.pay_per_video_usd;
  const job = (await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(structured).first<BoardJob>())!;
  await reviewJob(db, { id: structured, expectedUpdatedAt: job.updated_at, action: "publish", company: job.company, title: job.title, description: job.description,
    compensationType: job.compensation_type, compensationText: job.compensation_text, cashAmount: job.cash_amount, deliverables: job.deliverables, eligibility: job.eligibility,
    usageRights: job.usage_rights, applicationUrl: job.application_url, closingAt: job.closing_at, campaignKey: `campaign-${structured}`, notes: "", verified: true, payPerVideoUsd: 9999 });
  assert.equal((await db.prepare("SELECT pay_per_video_usd FROM board_jobs WHERE id=?").bind(structured).first<{ pay_per_video_usd: number }>())?.pay_per_video_usd, before);
});

test("an alert keeps the feed's pay range: min and max are saved, matched and described", async () => {
  const cheap = await submit("range-cheap", { title: "Range cheap", pay: { ...structuredInput().pay, amount: 60 } });
  const rich = await submit("range-rich", { title: "Range rich", pay: { ...structuredInput().pay, amount: 600 } });
  await publish(cheap, "2026-12-05T00:00:00.000Z");
  await publish(rich, "2026-12-05T00:00:00.000Z");
  const parsed = alertInputSchema.parse({ email: "range@example.com", minPay: "1", maxPay: "249" });
  assert.equal(parsed.maxPay, 249);
  assert.equal(alertInputSchema.parse({ email: "range@example.com", maxPay: "10000" }).maxPay, null, "the slider's top is no maximum");
  const created = await createAlert(db, parsed, { userId: "u-range", email: "range@example.com" }, "2026-12-04T00:00:00.000Z");
  assert.equal(created.status, "active");
  assert.equal(created.alert.max_pay, 249);
  assert.equal(describeAlert(created.alert), "$1–$249 per video");
  const found = (await alertMatches(db, created.alert, "2026-12-04T00:00:00.000Z", "2026-12-06T00:00:00.000Z")).map(job => job.id);
  assert.ok(found.includes(cheap) && !found.includes(rich), "only listings inside the range match");
  const wider = await createAlert(db, { ...parsed, maxPay: null }, { userId: "u-range", email: "range@example.com" });
  assert.notEqual(wider.status === "limited" ? null : wider.alert.id, created.alert.id, "a different range is a different alert");
});
