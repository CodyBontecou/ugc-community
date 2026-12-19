import { listCreatorApplications, applicationStatusLabel } from "./application-history";
import { EmailDeliveryError } from "../email/delivery";
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { creatorProfileSchema, generateProfile, getCreatorProfile, linkField, saveCreatorProfile, setListed, starterProfile } from "./profiles";
import { saveStarterProfile, submitApplication, type Application } from "./applications";
import { applicationEmailContent } from "./application-email";
import { linkHandle } from "./link-handle";
import { listBoardJobs } from "./search";
import { reviewJob, submitDirectJob } from "./store";
import { submissionSchema } from "./model";
import { applyJobBoardMigrations } from "./test-migrations";
const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
const profile = { name: "Jamie", headline: "Skincare UGC creator", bio: "I make skincare product demonstrations and reviews.", location: "US", niches: "Skincare", availability: "November", instagram: "https://instagram.com/jamie", tiktok: "", youtube: "", portfolio: "" };
const input = { message: "I create skincare demos and would love to make your launch video.", consent: true };
const user = (id: string) => ({ id, email: `${id}@example.com`, emailVerified: true });
before(async () => {
  await applyJobBoardMigrations(db);
});
after(async () => { await mf.dispose(); });
async function job(id: string, email: string | null = "apply@example.com") {
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, application_email, application_url, created_at, updated_at, published_at)
    VALUES (?, 'published', 'Brand', 'Skincare launch', 'Make a launch video', ?, 'https://example.com/form', ?, ?, ?)`)
    .bind(id, email, now, now, now).run();
}

test("profile validation rejects unsafe links and generation uses only supplied facts", () => {
  assert.equal(creatorProfileSchema.safeParse({ ...profile, instagram: "javascript:alert(1)" }).success, false);
  assert.equal(creatorProfileSchema.safeParse({ ...profile, instagram: "" }).success, false);
  const draft = generateProfile({ name: "Jamie", brief: profile.bio, location: "US", niches: "Skincare" });
  assert.match(draft.bio, /Jamie/); assert.match(draft.bio, /product demonstrations/);
  assert.equal(/followers|years|award/i.test(draft.bio), false);
});

test("a listing prompt lists or unlists only a saved profile and keeps the rest", async () => {
  assert.equal(await setListed(db, "no-profile-yet", true), null);
  await saveCreatorProfile(db, "lister", { ...profile, name: "Lee Lister" });
  const listed = await setListed(db, "lister", true);
  assert.equal(listed?.searchable, true);
  assert.match(listed?.publicSlug ?? "", /^lee-lister/);
  assert.equal(listed?.profile.headline, profile.headline);
  const unlisted = await setListed(db, "lister", false);
  assert.equal(unlisted?.searchable, false);
  assert.equal(unlisted?.publicSlug, listed?.publicSlug, "the public page keeps its address if listed again");
});

test("saving updates one reusable profile while preserving its share link", async () => {
  const saved = await saveCreatorProfile(db, "profile-owner", profile);
  const updated = await saveCreatorProfile(db, "profile-owner", { ...profile, headline: "Updated headline" });
  assert.equal(saved.shareId, updated.shareId);
  assert.equal(updated.profile.headline, "Updated headline");
  assert.equal(await getCreatorProfile(db, "another-owner"), null);
});

test("only explicitly email-enabled jobs offer quick apply and public feed hides recipient", async () => {
  await job("email"); await job("form", null);
  const feed = await listBoardJobs(db, { q: "", pay: "", page: 1 });
  assert.equal(feed.jobs.find(row => row.id === "email")?.email_apply_enabled, 1);
  assert.equal(feed.jobs.find(row => row.id === "form")?.email_apply_enabled, 0);
  assert.equal("application_email" in feed.jobs[0], false);
  assert.equal("submitter_email" in feed.jobs[0], false);
});

test("submission requires verified email, consent, a profile, and an open email destination", async () => {
  const send = async () => { throw new Error("Must not send"); };
  await assert.rejects(() => submitApplication(db, { ...user("blocked"), emailVerified: false }, "email", input, send), /Verify/);
  await assert.rejects(() => submitApplication(db, user("no-profile"), "email", input, send), /Save your creator profile/);
  await saveCreatorProfile(db, "eligible", profile);
  await assert.rejects(() => submitApplication(db, user("eligible"), "form", input, send), /does not accept email/);
  await assert.rejects(() => submitApplication(db, user("eligible"), "email", { ...input, consent: false }, send));
  await job("closed"); await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id='closed'").bind("2000-01-01T00:00:00.000Z").run();
  await assert.rejects(() => submitApplication(db, user("eligible"), "closed", input, send), /no longer open/);
});

test("retries keep original recipient, reply address, profile, and message and send once", async () => {
  await job("retry"); await saveCreatorProfile(db, "retry-user", profile);
  let attempts = 0;
  let snapshot: Application | undefined;
  await assert.rejects(() => submitApplication(db, user("retry-user"), "retry", input, async application => {
    snapshot = application; attempts++; throw new EmailDeliveryError("E_SENDER_NOT_VERIFIED");
  }), /not accepted/);
  assert.equal((await db.prepare("SELECT status FROM board_applications WHERE job_id='retry'").first<{ status: string }>())?.status, "failed");
  await saveCreatorProfile(db, "retry-user", { ...profile, name: "Changed name" });
  const result = await submitApplication(db, { ...user("retry-user"), email: "new@example.com" }, "retry", { ...input, message: "This new message should never replace the original." }, async (application, sentProfile) => {
    attempts++; assert.equal(application.id, snapshot?.id); assert.equal(sentProfile.name, "Jamie");
    assert.equal(application.message, input.message); assert.equal(application.reply_email, "retry-user@example.com");
    return "email-provider-id";
  });
  assert.equal(result.status, "sent");
  await submitApplication(db, user("retry-user"), "retry", input, async () => { throw new Error("Duplicate send"); });
  assert.equal(attempts, 2);
});

test("concurrent submits acquire one sending lease", async () => {
  await job("concurrent"); await saveCreatorProfile(db, "parallel-user", profile);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let started!: () => void;
  const ready = new Promise<void>(resolve => { started = resolve; });
  let sends = 0;
  const first = submitApplication(db, user("parallel-user"), "concurrent", input, async () => { sends++; started(); await gate; return "one-send"; });
  await ready;
  try { await assert.rejects(() => submitApplication(db, user("parallel-user"), "concurrent", input, async () => { sends++; return "duplicate"; }), /being sent/); }
  finally { release(); }
  await first; assert.equal(sends, 1);
});

test("stale uncertain sends and changed email destinations cannot resend", async () => {
  await job("old"); await saveCreatorProfile(db, "old-user", profile);
  await assert.rejects(() => submitApplication(db, user("old-user"), "old", input, async () => { throw new Error("Timeout"); }));
  await db.prepare("UPDATE board_applications SET created_at=? WHERE job_id='old'").bind("2000-01-01T00:00:00.000Z").run();
  await assert.rejects(() => submitApplication(db, user("old-user"), "old", input, async () => "bad"), /needs checking/);
  await job("changed"); await saveCreatorProfile(db, "changed-user", profile);
  await assert.rejects(() => submitApplication(db, user("changed-user"), "changed", input, async () => { throw new Error("Timeout"); }));
  await db.prepare("UPDATE board_jobs SET application_email='different@example.com' WHERE id='changed'").run();
  await assert.rejects(() => submitApplication(db, user("changed-user"), "changed", input, async () => "bad"), /destination changed/);
});

test("daily application cap is enforced atomically", async () => {
  await saveCreatorProfile(db, "limited", profile);
  for (let i = 0; i < 11; i++) await job(`limit-${i}`);
  const results = await Promise.allSettled(Array.from({ length: 11 }, (_, i) => submitApplication(db, user("limited"), `limit-${i}`, input, async () => `provider-${i}`)));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 10);
  assert.equal(results.filter(result => result.status === "rejected").length, 1);
});

test("private contact email never automatically becomes application email", async () => {
  const data = submissionSchema.parse({ contactEmail: "private@example.com", company: "Direct", title: "Role", description: "Create content", compensationType: "cash", compensationText: "$100", cashAmount: 100, deliverables: "One video", eligibility: "US", usageRights: "Organic", applicationUrl: "https://example.com/form", closingAt: new Date(Date.now() + 86400_000).toISOString() });
  const id = await submitDirectJob(db, data, { id: "direct-brand", email: data.contactEmail });
  const row = await db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<{ application_email: string | null; updated_at: string }>();
  assert.equal(row?.application_email, null);
  await reviewJob(db, { id, expectedUpdatedAt: row!.updated_at, action: "publish", company: data.company, title: data.title, description: data.description, compensationType: data.compensationType, compensationText: data.compensationText, cashAmount: data.cashAmount, deliverables: data.deliverables, eligibility: data.eligibility, usageRights: data.usageRights, applicationUrl: data.applicationUrl, applicationEmail: "hiring@example.com", closingAt: data.closingAt, campaignKey: "direct-role", notes: "Explicitly accepts email applications", verified: true });
  assert.equal((await db.prepare("SELECT application_email FROM board_jobs WHERE id=?").bind(id).first<{ application_email: string }>())?.application_email, "hiring@example.com");
});

test("employer email escapes user HTML and contains a useful profile CTA", () => {
  const content = applicationEmailContent({ id: "opaque-id", job_title: "Launch <video>", company: "Brand", message: "<script>alert(1)</script>" } as Application, { ...profile, name: "<img src=x>" });
  assert.equal(content.html.includes("<script>"), false);
  assert.equal(content.html.includes("<img src=x>"), false);
  assert.match(content.html, /View creator profile/);
  assert.match(content.text, /https:\/\/ugc.community\/applications\/opaque-id\/profile/);
});


test("an ambiguous Cloudflare send is never repeated, even after its lease expires", async () => {
  await job("uncertain"); await saveCreatorProfile(db, "uncertain-user", profile);
  let sends = 0;
  await assert.rejects(() => submitApplication(db, user("uncertain-user"), "uncertain", input, async () => { sends++; throw new Error("Connection lost after submission"); }), /Contact support/);
  const row = await db.prepare("SELECT status, failure_retryable FROM board_applications WHERE job_id='uncertain'").first<{ status: string; failure_retryable: number }>();
  assert.equal(row?.status, "sending"); assert.equal(row.failure_retryable, 0);
  await assert.rejects(() => submitApplication(db, user("uncertain-user"), "uncertain", input, async () => { sends++; return "duplicate"; }), /needs checking/);
  assert.equal(sends, 1);
  await db.prepare("UPDATE board_applications SET status='failed' WHERE job_id='uncertain'").run();
  await assert.rejects(() => submitApplication(db, user("uncertain-user"), "uncertain", input, async () => { sends++; return "legacy-duplicate"; }), /needs checking/);
  assert.equal(sends, 1);
});


test("dashboard history is private to its creator and keeps submitted job snapshots", async () => {
  await job("history-job");
  await saveCreatorProfile(db, "history-owner", profile);
  await submitApplication(db, user("history-owner"), "history-job", input, async () => "history-message");
  await db.prepare("UPDATE board_jobs SET title='Changed listing title', status='closed' WHERE id='history-job'").run();
  const history = await listCreatorApplications(db, "history-owner");
  assert.equal(history.length, 1);
  assert.equal(history[0].job_title, "Skincare launch");
  assert.equal(history[0].company, "Brand");
  assert.equal(applicationStatusLabel(history[0]), "Sent");
  assert.deepEqual(await listCreatorApplications(db, "another-history-owner"), []);
});

test("a starter profile from the apply page files the link by host and passes the profile rules", () => {
  assert.equal(linkField("https://www.tiktok.com/@maya"), "tiktok");
  assert.equal(linkField("https://vm.tiktok.com/abc"), "tiktok");
  assert.equal(linkField("https://instagram.com/maya"), "instagram");
  assert.equal(linkField("https://youtu.be/x"), "youtube");
  assert.equal(linkField("https://maya.studio"), "portfolio");
  const starter = starterProfile({ name: " Maya ", link: "tiktok.com/@maya", niches: "Skincare" });
  assert.equal(starter.tiktok, "https://tiktok.com/@maya", "a link typed without https:// gets it");
  assert.equal(starter.name, "Maya");
  assert.match(starter.headline, /Skincare UGC creator/);
  const several = starterProfile({ name: "Sam", link: "tiktok.com/@sam", niches: "Fashion, try-on hauls" });
  assert.equal(several.headline, "Fashion UGC creator", "the headline names the first niche only");
  assert.equal(several.bio.includes("try-on"), false, "the bio doesn't repeat the niches, which have their own field");
  assert.equal(creatorProfileSchema.safeParse(starter).success, true);
  assert.equal(creatorProfileSchema.safeParse(starterProfile({ name: "A", link: "", niches: "" })).success, false, "no link is refused");
  assert.equal(creatorProfileSchema.safeParse(starterProfile({ name: "A", link: "x.co", niches: "" })).success, true, "a one-letter name still makes a valid bio");
  assert.equal(starterProfile({ name: "A", link: "javascript:alert(1)", niches: "" }).portfolio, "javascript:alert(1)", "a scheme is kept, so the link rule rejects it");
  assert.equal(creatorProfileSchema.safeParse(starterProfile({ name: "A", link: "javascript:alert(1)", niches: "" })).success, false);
});

test("a first-time applicant's profile is saved with the application, unlisted, and never overwrites one", async () => {
  await job("starter-job");
  const starter = starterProfile({ name: "Sam Starter", link: "instagram.com/sam", niches: "Fitness" });
  const sent: string[] = [];
  const send = async (application: Application) => { sent.push(application.profile_json); return "provider-starter"; };
  assert.equal(await saveStarterProfile(db, user("starter"), input), false, "no profile in the body: nothing to save");
  await assert.rejects(() => saveStarterProfile(db, user("starter"), { message: "short", consent: true, profile: starter }), /at least 20/);
  assert.equal(await getCreatorProfile(db, "starter"), null, "a rejected message saves no profile");
  await assert.rejects(() => saveStarterProfile(db, { id: "starter", emailVerified: false }, { ...input, profile: starter }), /Verify your email/);
  await assert.rejects(() => saveStarterProfile(db, user("starter"), { ...input, profile: { ...starter, instagram: "" } }), /at least one/);
  assert.equal(await saveStarterProfile(db, user("starter"), { ...input, profile: { ...starter, searchable: true } }), true);
  const saved = await getCreatorProfile(db, "starter");
  assert.equal(saved?.profile.instagram, "https://instagram.com/sam");
  assert.equal(saved?.searchable, false, "it starts unlisted whatever the body says");
  const application = await submitApplication(db, user("starter"), "starter-job", { ...input, profile: starter }, send);
  assert.equal(application.status, "sent");
  assert.equal(JSON.parse(sent[0]).name, "Sam Starter");
  assert.equal(await saveStarterProfile(db, user("starter"), { ...input, profile: { ...starter, name: "Someone Else" } }), false);
  assert.equal((await getCreatorProfile(db, "starter"))?.profile.name, "Sam Starter", "an existing profile is kept");
});

test("work links read as handles, and the brand's email shows them and links to the applicant inbox", () => {
  assert.equal(linkHandle("https://tiktok.com/@samtries", "TikTok"), "@samtries");
  assert.equal(linkHandle("https://www.instagram.com/maya.films/", "Instagram"), "@maya.films");
  assert.equal(linkHandle("https://instagram.com/p/abc123", "Instagram"), "Instagram", "a single post has no handle");
  assert.equal(linkHandle("https://www.youtube.com/@maya", "YouTube"), "@maya");
  assert.equal(linkHandle("https://youtube.com/channel/UC123", "YouTube"), "YouTube");
  assert.equal(linkHandle("https://maya.studio/", "Portfolio"), "maya.studio");
  assert.equal(linkHandle("not a link", "Portfolio"), "Portfolio");
  const content = applicationEmailContent({ id: "app-1", job_id: "job 1", job_title: "Haul", company: "Brand", message: "Hi" } as Application, { ...profile, tiktok: "https://tiktok.com/@jamie" });
  assert.match(content.html, />@jamie</);
  assert.match(content.html, /href="https:\/\/ugc\.community\/dashboard\/postings\/job%201\/applicants"/);
  assert.match(content.text, /See and sort all applicants for this listing: https:\/\/ugc\.community\/dashboard\/postings\/job%201\/applicants/);
});
