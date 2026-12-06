import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database, R2Bucket } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { saveCreatorProfile, saveCreatorRates, getCreatorProfile, visibleRates } from "./profiles";
import { parseRateInput, rateLines, startingRate } from "./rates";
import { addLinkItem, deleteItem, listPortfolio, publicPortfolio, reorderItems, startUpload, finishUpload, refreshUploads, updateItem, portfolioSummaries } from "./portfolio";
import { collabForToken, decide, listCreatorCollabs, publicCollabs, requestConfirmation, sweepCollabs, updateCreatorCollab, verifiedCounts, withdrawRequest } from "./collabs";
import { actOnCommunityReport, communityQueue, reportCommunityContent } from "./community-reports";
import type { CollabMail } from "./collab-email";
import type { StreamConfig } from "./stream";
import type { Question } from "@/lib/decisions/jev";
import { approvalQueue, decideUpload, frameTimes, reviewUpload, sweepUploadReviews } from "./upload-review";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const bucket = await mf.getR2Bucket("CREATOR_MEDIA") as unknown as R2Bucket;
const profile = { name: "Jamie Rivera", headline: "Skincare UGC creator", bio: "I make skincare product demonstrations and reviews.", location: "US", niches: "Skincare", availability: "November", instagram: "https://instagram.com/jamie", tiktok: "", youtube: "", portfolio: "" };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
// Offline stand-in for YouTube: oEmbed gives a title, the thumbnail is a tiny PNG.
const fetcher = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("oembed")) return Response.json({ title: "Glow serum hook" });
  if (url.includes("ytimg")) return new Response(PNG, { headers: { "Content-Type": "image/png" } });
  return new Response("no", { status: 404 });
}) as typeof fetch;

async function user(id: string) {
  const now = Date.now();
  await db.prepare("INSERT OR IGNORE INTO users (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)").bind(id, id, `${id}@example.com`, now, now).run();
  await saveCreatorProfile(db, id, { ...profile, searchable: true });
}
async function sentApplication(userId: string, jobId: string, recipient = "brand@acme.test", submitter: string | null = null) {
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, submitter_user_id, created_at, updated_at, published_at)
    VALUES (?, 'published', 'Acme Skincare', 'Serum launch', 'Make a launch video', ?, ?, ?, ?, ?)`).bind(jobId, recipient, submitter, now, now, now).run();
  const id = `app-${jobId}`;
  await db.prepare(`INSERT INTO board_applications (id, job_id, user_id, recipient, reply_email, job_title, company, profile_json, message, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'Serum launch', 'Acme Skincare', ?, 'message', 'sent', ?)`).bind(id, jobId, userId, recipient, `${userId}@example.com`, JSON.stringify(profile), now).run();
  return id;
}
const mailbox: CollabMail[] = [];
const send = async (mail: CollabMail) => { mailbox.push(mail); };
const tokenFrom = (mail: CollabMail) => /\/collabs\/confirm\/([A-Za-z0-9_-]+)/.exec(mail.text)![1];

before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

test("rates: parsing, display and who sees them", async () => {
  assert.equal(parseRateInput("$1,200"), 1200);
  assert.equal(parseRateInput(""), null);
  assert.equal(parseRateInput("12.5"), "invalid");
  await user("rates-user");
  await saveCreatorRates(db, "rates-user", { rates: { oneVideo: 150, rawFootage: 50 }, visibility: "applications" });
  // The profile editor doesn't send rates; saving it keeps them.
  await saveCreatorProfile(db, "rates-user", { ...profile, headline: "New headline", searchable: true });
  const saved = (await getCreatorProfile(db, "rates-user"))!.profile;
  assert.equal(saved.rates?.oneVideo, 150);
  assert.equal(visibleRates(saved, "public"), null);
  assert.equal(visibleRates(saved, "application")?.oneVideo, 150);
  assert.deepEqual(rateLines(saved.rates).map(line => line.value), ["$150", "+$50"]);
  assert.equal(startingRate(saved.rates), 150);
  await saveCreatorRates(db, "rates-user", { rates: { oneVideo: 150 }, visibility: "hidden" });
  assert.equal(visibleRates((await getCreatorProfile(db, "rates-user"))!.profile, "application"), null);
});

test("portfolio: links, featuring, ordering, limits and deletion", async () => {
  await user("folio");
  const first = await addLinkItem(db, bucket, "folio", { url: "https://www.youtube.com/watch?v=abcdefghijk", formats: ["Hook"] }, { fetcher });
  assert.equal(first.title, "Glow serum hook");
  assert.match(first.thumbnail ?? "", /^\/portfolio-media\/[a-f0-9]{32}\.png$/);
  await assert.rejects(addLinkItem(db, bucket, "folio", { url: "https://youtu.be/abcdefghijk" }, { fetcher }), /already in your portfolio/);
  await assert.rejects(addLinkItem(db, bucket, "folio", { url: "https://drive.google.com/file/d/x" }, { fetcher }), /File-sharing links/);
  const second = await addLinkItem(db, bucket, "folio", { url: "https://www.youtube.com/watch?v=bbbbbbbbbbb", title: "Demo", formats: ["Demo / how-to"] }, { fetcher });
  const items = await Promise.all(["ccccccccccc", "ddddddddddd"].map(id => addLinkItem(db, bucket, "folio", { url: `https://www.youtube.com/watch?v=${id}` }, { fetcher })));
  for (const item of [first, second, items[0]]) await updateItem(db, "folio", item.id, { featured: true });
  await assert.rejects(updateItem(db, "folio", items[1].id, { featured: true }), /feature 3/);
  const reordered = await reorderItems(db, "folio", [items[1].id, items[0].id, second.id, first.id]);
  assert.deepEqual(reordered.map(item => item.id), [items[1].id, items[0].id, second.id, first.id]);
  await assert.rejects(reorderItems(db, "folio", [first.id]), /changed/);
  const summary = (await portfolioSummaries(db, ["folio"])).get("folio")!;
  assert.equal(summary.count, 4);
  assert.deepEqual(summary.formats.sort(), ["Demo / how-to", "Hook"]);
  await deleteItem(db, bucket, null, "folio", first.id);
  assert.equal((await listPortfolio(db, "folio")).length, 3);
  assert.equal(await bucket.get(`portfolio-media/${first.thumbnail!.split("/").pop()}`), null);
});

test("portfolio uploads go through Stream and show publicly only when ready and approved", async () => {
  await user("uploader");
  await assert.rejects(startUpload(db, null, "uploader", { title: "x", size: 10, type: "video/mp4" }), /aren’t switched on/);
  const calls: string[] = [];
  let state = "pendingupload";
  const stream: StreamConfig = { accountId: "acct", apiToken: "token", fetcher: (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.endsWith("/direct_upload")) return Response.json({ success: true, result: { uid: "vid123", uploadURL: "https://upload.example/vid123" } });
    return Response.json({ success: true, result: { uid: "vid123", readyToStream: state === "ready", duration: 42, status: { state } } });
  }) as typeof fetch };
  await assert.rejects(startUpload(db, stream, "uploader", { title: "Long", size: 10, type: "video/mp4", durationSeconds: 134 }), /2:14 long/);
  await assert.rejects(startUpload(db, stream, "uploader", { title: "Big", size: 300 * 1024 * 1024, type: "video/mp4" }), /200 MB/);
  await assert.rejects(startUpload(db, stream, "uploader", { title: "Gif", size: 10, type: "image/gif" }), /MP4, MOV or WebM/);
  // No Stream storage (no plan, or full): a clear message instead of "try again".
  const full: StreamConfig = { accountId: "acct", apiToken: "token", fetcher: (async () => Response.json({ success: false, errors: [{ message: "Storage capacity exceeded: You have exceeded your allocated storage quota." }] }, { status: 413 })) as typeof fetch };
  await assert.rejects(startUpload(db, full, "uploader", { title: "Full", size: 10, type: "video/mp4" }), /Uploads are paused for now/);
  const { item, uploadURL } = await startUpload(db, stream, "uploader", { title: "Unboxing", size: 1000, type: "video/mp4", durationSeconds: 42 });
  assert.equal(uploadURL, "https://upload.example/vid123");
  assert.equal(item.streamStatus, "uploading");
  state = "inprogress";
  assert.equal((await finishUpload(db, stream, "uploader", item.id)).streamStatus, "processing");
  assert.equal((await publicPortfolio(db, "uploader")).length, 0);
  state = "ready";
  await refreshUploads(db, stream, "uploader");
  // Ready, but waiting for an admin: only the owner sees it.
  assert.equal((await publicPortfolio(db, "uploader")).length, 0);
  assert.equal((await listPortfolio(db, "uploader"))[0].review, "waiting");
  assert.deepEqual((await approvalQueue(db)).map(entry => entry.id), [item.id]);
  await decideUpload(db, { id: item.id, action: "approve" }, "admin@example.com", { send });
  assert.match(mailbox.at(-1)!.subject, /on your portfolio/);
  const shown = await publicPortfolio(db, "uploader");
  assert.equal(shown.length, 1);
  assert.equal(shown[0].streamId, "vid123");
  assert.equal((await listPortfolio(db, "uploader"))[0].review, "approved");
  await assert.rejects(decideUpload(db, { id: item.id, action: "reject" }, "admin@example.com", { send }), /already decided/);
  assert.ok(calls.some(call => call.startsWith("POST") && call.endsWith("/direct_upload")));
});

test("upload review: AI verdict on sampled frames, one admin email, reject hides it", async () => {
  await user("reviewed");
  const now = Date.now();
  const insert = (id: string, streamId: string) => db.prepare(`INSERT INTO creator_portfolio_items (id, user_id, kind, stream_id, stream_status, duration_s, title, formats_json, featured, position, created_at, updated_at)
    VALUES (?, 'reviewed', 'upload', ?, 'ready', 40, 'Serum demo', '["Demo / how-to"]', 0, 0, ?, ?)`).bind(id, streamId, now, now).run();
  await insert("up-a", "stream-a"); await insert("up-b", "stream-b");
  assert.deepEqual(frameTimes(40), [4, 12, 20, 28, 36]);
  assert.deepEqual(frameTimes(null), [1]);
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const frameUrls: string[] = [];
  const frames = (async (input: RequestInfo | URL) => { frameUrls.push(String(input)); return new Response(JPEG, { headers: { "Content-Type": "image/jpeg" } }); }) as typeof fetch;
  const seen: unknown[] = [];
  const decider = async (state: unknown, questions: Record<string, Question>) => {
    seen.push(state);
    assert.ok("recommendation" in questions && "sexual" in questions);
    return { model: "typesafe/jev-1.13-test", answers: { sexual: { type: "noul" as const, noul: 0.03 }, not_creator_work: { type: "noul" as const, noul: 0.62 }, recommendation: { type: "choice" as const, choice: "look", probabilities: { look: 0.7 } } }, cost: 0.0001, inputTokens: 900, latencyMs: 12 };
  };
  assert.deepEqual(await reviewUpload(db, "up-a", decider, { fetcher: frames, now }), { ok: true });
  assert.equal(frameUrls.length, 5);
  assert.ok(frameUrls.every(url => url.startsWith("https://videodelivery.net/stream-a/thumbnails/thumbnail.jpg?time=") && url.endsWith("&height=720")));
  // The model gets frames and what the video says about itself, never who uploaded it.
  const state = seen[0] as { frames: { type: string; image_url: { url: string } }[]; title: string };
  assert.equal(state.frames.length, 5);
  assert.ok(state.frames[0].image_url.url.startsWith("data:image/jpeg;base64,"));
  assert.equal(state.title, "Serum demo");
  assert.doesNotMatch(JSON.stringify(state), /reviewed@example\.com|"reviewed"|Jamie/);
  const entry = (await approvalQueue(db)).find(row => row.id === "up-a")!;
  assert.equal(entry.aiReview?.recommendation, "look");
  assert.deepEqual(entry.aiReview?.flags.map(flag => flag.label), ["Not creator work / spam"]);

  // Cron: reviews the other upload, then emails admins once about both.
  const adminMail: CollabMail[] = [];
  const sweep = () => sweepUploadReviews(db, { stream: null, decider, admins: ["admin@example.com"], send: async mail => { adminMail.push(mail); }, origin: "https://ugc.test", fetcher: frames, now });
  const first = await sweep();
  assert.equal(first.reviewed, 1);
  assert.ok(first.notified >= 2);
  assert.equal(adminMail.length, 1);
  assert.match(adminMail[0].text, /“Serum demo” by Jamie Rivera: AI: look closer · Not creator work \/ spam 62%/);
  assert.match(adminMail[0].text, /https:\/\/ugc\.test\/dashboard\/admin\/community/);
  await sweep();
  assert.equal(adminMail.length, 1);

  await decideUpload(db, { id: "up-b", action: "reject", note: "Please upload your own content work." }, "admin@example.com", { send });
  assert.match(mailbox.at(-1)!.subject, /wasn’t approved/);
  const rejected = (await listPortfolio(db, "reviewed")).find(row => row.id === "up-b")!;
  assert.equal(rejected.review, "rejected");
  assert.equal(rejected.hiddenNote, "Please upload your own content work.");
  assert.equal((await publicPortfolio(db, "reviewed")).length, 0);
  assert.equal((await approvalQueue(db)).some(row => row.id === "up-b"), false);
});

test("verified work: request, brand confirms once, testimonial shows on the profile", async () => {
  await user("creator-a");
  const applicationId = await sentApplication("creator-a", "job-a");
  mailbox.length = 0;
  const request = await requestConfirmation(db, { id: "creator-a", email: "creator-a@example.com" }, applicationId, { note: "Made 3 videos in March" }, { send, origin: "https://ugc.community" });
  assert.equal(request.status, "requested");
  assert.equal(mailbox[0].to, "brand@acme.test");
  assert.match(mailbox[0].subject, /Did you hire Jamie Rivera/);
  await assert.rejects(requestConfirmation(db, { id: "creator-a", email: "creator-a@example.com" }, applicationId, {}, { send, origin: "https://ugc.community" }), /already asked/);
  const token = tokenFrom(mailbox[0]);
  const view = await collabForToken(db, token);
  assert.equal(view?.state, "open");
  assert.equal(view?.note, "Made 3 videos in March");
  await decide(db, token, { decision: "confirm", testimonial: "Fast and on brief.", name: "Priya", role: "Growth lead", showCompany: true }, { send, origin: "https://ugc.community" });
  assert.equal(mailbox.at(-1)!.to, "creator-a@example.com");
  await assert.rejects(decide(db, token, { decision: "decline" }, { send, origin: "https://ugc.community" }), /already been answered/);
  const shown = await publicCollabs(db, "creator-a");
  assert.equal(shown[0].company, "Acme Skincare");
  assert.equal(shown[0].byline, "Priya, Growth lead");
  assert.equal((await verifiedCounts(db, ["creator-a"])).get("creator-a"), 1);
  // Linking a portfolio video marks it "hired by"; hiding the job takes it off the profile.
  const item = await addLinkItem(db, bucket, "creator-a", { url: "https://www.youtube.com/watch?v=eeeeeeeeeee" }, { fetcher });
  await updateCreatorCollab(db, "creator-a", request.id, { portfolioItemId: item.id });
  assert.equal((await publicPortfolio(db, "creator-a"))[0].verifiedCompany, "Acme Skincare");
  await updateCreatorCollab(db, "creator-a", request.id, { shown: false });
  assert.equal((await publicCollabs(db, "creator-a")).length, 0);
});

test("verified work: no self-confirmation, open request cap, decline and withdraw", async () => {
  await user("creator-b");
  const own = await sentApplication("creator-b", "job-own", "brand2@acme.test", "creator-b");
  await assert.rejects(requestConfirmation(db, { id: "creator-b", email: "creator-b@example.com" }, own, {}, { send, origin: "https://ugc.community" }), /posted from your account/);
  const ownEmail = await sentApplication("creator-b", "job-own-email", "creator-b@example.com");
  await assert.rejects(requestConfirmation(db, { id: "creator-b", email: "Creator-B@example.com" }, ownEmail, {}, { send, origin: "https://ugc.community" }), /posted from your account/);
  const ids = [];
  for (let n = 0; n < 6; n += 1) ids.push(await sentApplication("creator-b", `job-b-${n}`));
  mailbox.length = 0;
  for (const id of ids.slice(0, 5)) await requestConfirmation(db, { id: "creator-b", email: "creator-b@example.com" }, id, {}, { send, origin: "https://ugc.community" });
  await assert.rejects(requestConfirmation(db, { id: "creator-b", email: "creator-b@example.com" }, ids[5], {}, { send, origin: "https://ugc.community" }), /5 open requests/);
  await decide(db, tokenFrom(mailbox[0]), { decision: "decline" }, { send, origin: "https://ugc.community" });
  assert.match(mailbox.at(-1)!.subject, /didn’t confirm/);
  const open = (await listCreatorCollabs(db, "creator-b")).filter(collab => collab.status === "requested");
  await withdrawRequest(db, "creator-b", open[0].id);
  await requestConfirmation(db, { id: "creator-b", email: "creator-b@example.com" }, ids[5], {}, { send, origin: "https://ugc.community" });
  // A failed send leaves nothing behind.
  const failing = await sentApplication("creator-b", "job-b-fail");
  await withdrawRequest(db, "creator-b", (await listCreatorCollabs(db, "creator-b")).find(collab => collab.status === "requested")!.id);
  await assert.rejects(requestConfirmation(db, { id: "creator-b", email: "creator-b@example.com" }, failing, {}, { send: async () => { throw new Error("down"); }, origin: "https://ugc.community" }), /couldn’t send/);
  assert.equal((await listCreatorCollabs(db, "creator-b")).some(collab => collab.applicationId === failing), false);
});

test("verified work: one reminder on day 7, expiry on day 14, both links work", async () => {
  await user("creator-c");
  const applicationId = await sentApplication("creator-c", "job-c", "late@brand.test");
  mailbox.length = 0;
  const start = Date.now();
  await requestConfirmation(db, { id: "creator-c", email: "creator-c@example.com" }, applicationId, {}, { send, origin: "https://ugc.community", now: start });
  const firstToken = tokenFrom(mailbox[0]);
  const toBrand = () => mailbox.filter(mail => mail.to === "late@brand.test");
  await sweepCollabs(db, { send, origin: "https://ugc.community", now: start + 6 * 86_400_000 });
  assert.equal(toBrand().length, 1);
  await sweepCollabs(db, { send, origin: "https://ugc.community", now: start + 7 * 86_400_000 + 1 });
  await sweepCollabs(db, { send, origin: "https://ugc.community", now: start + 8 * 86_400_000 });
  assert.equal(toBrand().length, 2);
  assert.match(toBrand()[1].subject, /^Reminder/);
  const reminderToken = tokenFrom(toBrand()[1]);
  assert.notEqual(reminderToken, firstToken);
  assert.equal((await collabForToken(db, firstToken, start + 8 * 86_400_000))?.state, "open");
  assert.equal((await collabForToken(db, reminderToken, start + 8 * 86_400_000))?.state, "open");
  const swept = await sweepCollabs(db, { send, origin: "https://ugc.community", now: start + 14 * 86_400_000 + 1 });
  assert.ok(swept.expired >= 1);
  assert.equal((await collabForToken(db, reminderToken))?.state, "expired");
});

test("reports: one per reporter, admin hides an item and revokes a testimonial", async () => {
  await user("reported");
  const item = await addLinkItem(db, bucket, "reported", { url: "https://www.youtube.com/watch?v=fffffffffff" }, { fetcher });
  const first = await reportCommunityContent(db, { subjectType: "portfolio_item", subjectId: item.id, reason: "not_theirs" }, { key: "k1", userId: null });
  assert.equal(first.firstReport, true);
  assert.equal((await reportCommunityContent(db, { subjectType: "portfolio_item", subjectId: item.id, reason: "spam" }, { key: "k1", userId: null })).counted, false);
  await reportCommunityContent(db, { subjectType: "portfolio_item", subjectId: item.id, reason: "unsafe" }, { key: "k2", userId: null });
  await assert.rejects(reportCommunityContent(db, { subjectType: "portfolio_item", subjectId: item.id, reason: "made_up" }, { key: "k3", userId: null }));
  await assert.rejects(reportCommunityContent(db, { subjectType: "portfolio_item", subjectId: item.id, reason: "spam" }, { key: "k4", userId: "reported" }), /your own/);
  const queue = await communityQueue(db);
  const entry = queue.find(row => row.subjectId === item.id)!;
  assert.equal(entry.reports.length, 2);
  mailbox.length = 0;
  await actOnCommunityReport(db, { subjectType: "portfolio_item", subjectId: item.id, action: "hide", note: "Shows another creator’s video." }, "admin@example.com", { send });
  assert.equal((await publicPortfolio(db, "reported")).length, 0);
  assert.equal((await listPortfolio(db, "reported"))[0].hiddenNote, "Shows another creator’s video.");
  assert.match(mailbox[0].subject, /hidden/);
  assert.equal((await communityQueue(db)).some(row => row.subjectId === item.id), false);

  const applicationId = await sentApplication("reported", "job-r");
  await requestConfirmation(db, { id: "reported", email: "reported@example.com" }, applicationId, {}, { send, origin: "https://ugc.community" });
  const token = tokenFrom(mailbox.at(-1)!);
  await decide(db, token, { decision: "confirm", testimonial: "Great work" }, { send, origin: "https://ugc.community" });
  const collab = (await listCreatorCollabs(db, "reported"))[0];
  await reportCommunityContent(db, { subjectType: "testimonial", subjectId: collab.id, reason: "never_wrote" }, { key: "k5", userId: null });
  await actOnCommunityReport(db, { subjectType: "testimonial", subjectId: collab.id, action: "revoke" }, "admin@example.com", { send });
  assert.equal((await publicCollabs(db, "reported")).length, 0);
  assert.equal((await listCreatorCollabs(db, "reported"))[0].status, "revoked");
});

test("application email: rates follow visibility, verified count and featured links appear", async () => {
  const { applicationEmailContent } = await import("./application-email");
  const application = { id: "app-x", job_title: "Serum launch", company: "Acme", message: "I would love to make this video for you." } as never;
  const withRates = { ...profile, rates: { oneVideo: 150, bundle3: 400, rawFootage: 50 }, ratesVisibility: "applications" as const };
  const email = applicationEmailContent(application, withRates, null, { verified: 2, featured: [{ title: "AM routine", platform: "TikTok", url: "https://www.tiktok.com/@j/video/1" }] });
  assert.match(email.text, /2 brands confirmed hiring Jamie/);
  assert.match(email.text, /One video: from \$150/);
  assert.match(email.text, /Bundle of 3: from \$400/);
  assert.doesNotMatch(email.text, /Raw footage/);
  assert.match(email.html, /AM routine<\/a> · TikTok/);
  const hidden = applicationEmailContent(application, { ...withRates, ratesVisibility: "hidden" });
  assert.doesNotMatch(hidden.text, /\$150/);
  assert.doesNotMatch(hidden.text, /confirmed hiring/);
});
