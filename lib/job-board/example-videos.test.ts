import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { structuredInput } from "./fixtures/structured-submission";
import { structuredSubmissionSchema } from "./structured";
import { reviewJob, submitStructuredJob } from "./store";
import { publicJob } from "./job-page";
import { relistDraft } from "./listing-actions";
import { agentReviewQueue } from "./agent-review";
import { exampleVideoProblem, exampleVideosSchema, jobMediaPath, parseExampleVideos, serveJobMedia } from "./example-videos";
import type { BoardJob } from "./model";
import { applyJobBoardMigrations } from "./test-migrations";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"], r2Buckets: ["CREATOR_MEDIA"] });
const { JOB_BOARD: db, CREATOR_MEDIA: bucket } = await mf.getBindings<Pick<CloudflareEnv, "JOB_BOARD" | "CREATOR_MEDIA">>();
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=="), c => c.charCodeAt(0));
const YT = (id: string) => `https://youtu.be/${id}`;
const canonical = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const future = new Date(Date.now() + 14 * 86400_000).toISOString();

/** YouTube oEmbed and thumbnails, offline. Counts requests so reused links can be checked. */
let requests = 0;
const fetcher = (async (input: RequestInfo | URL) => {
  requests++;
  const url = String(input);
  if (url.includes("/oembed")) return Response.json({ title: `Video ${new URL(url).searchParams.get("url")?.slice(-11)}` });
  if (url.includes("i.ytimg.com")) return new Response(PNG);
  return new Response("", { status: 404 });
}) as typeof fetch;

const submit = (userId: string, overrides: Record<string, unknown> = {}, resubmit?: string) =>
  submitStructuredJob(db, structuredSubmissionSchema.parse(structuredInput(overrides)), { id: userId, email: "brand@glowlab.com" }, async () => "ok", resubmit, { bucket, fetcher });
const job = (id: string) => db.prepare("SELECT * FROM board_jobs WHERE id=?").bind(id).first<BoardJob>();
const review = async (id: string, extra: Record<string, unknown> = {}) => {
  const row = (await job(id))!;
  return reviewJob(db, { id, expectedUpdatedAt: row.updated_at, action: "publish", company: row.company, title: row.title, description: row.description,
    compensationType: row.compensation_type, compensationText: row.compensation_text, cashAmount: row.cash_amount, deliverables: row.deliverables,
    eligibility: row.eligibility, usageRights: row.usage_rights, applicationUrl: row.application_url, closingAt: future, campaignKey: `campaign-${id}`,
    notes: "", verified: true, ...extra });
};

test("links are checked, canonical, unique and at most three", () => {
  const parsed = exampleVideosSchema.parse([{ url: YT("aaaaaaaaaaa"), note: "  the hook  " }, { url: canonical("aaaaaaaaaaa") }, { url: "https://www.tiktok.com/@glow/video/1234567890123" }]);
  assert.deepEqual(parsed, [{ url: canonical("aaaaaaaaaaa"), note: "the hook" }, { url: "https://www.tiktok.com/@glow/video/1234567890123", note: "" }]);
  assert.match(exampleVideoProblem("https://drive.google.com/file/d/x"), /File-sharing links/);
  assert.match(exampleVideoProblem("https://example.com/video.mp4"), /TikTok, Instagram, YouTube or Vimeo/);
  assert.equal(exampleVideoProblem(""), "");
  assert.equal(exampleVideosSchema.safeParse([{ url: "https://example.com/x" }]).success, false);
  assert.equal(exampleVideosSchema.safeParse(["a", "b", "c", "d"].map(c => ({ url: YT(c.repeat(11)) }))).success, false);
  assert.equal(exampleVideosSchema.safeParse([{ url: YT("aaaaaaaaaaa"), note: "x".repeat(201) }]).success, false);
  // Optional: a submission without the field is fine.
  assert.deepEqual(structuredSubmissionSchema.parse(structuredInput()).exampleVideos, []);
});

test("a submission stores titles and thumbnails; the job page shows them once published; review can remove them", async () => {
  const id = await submit("u-videos", { exampleVideos: [{ url: YT("bbbbbbbbbbb"), note: "Fast hook, product in the first second" }] });
  const stored = parseExampleVideos((await job(id))!.example_videos);
  assert.equal(stored.length, 1);
  assert.deepEqual({ ...stored[0], file: null }, { url: canonical("bbbbbbbbbbb"), platform: "youtube", title: "Video bbbbbbbbbbb", file: null, note: "Fast hook, product in the first second" });
  const file = stored[0].file!;
  assert.equal(jobMediaPath(file), `/job-media/${file}`);
  const served = await serveJobMedia(bucket, file);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");
  assert.equal((await serveJobMedia(bucket, "../company-logos/x.png")).status, 404);
  // Not in the structured terms: the column is the one copy, so a review removal sticks.
  assert.equal(JSON.parse((await job(id))!.submission_terms!).exampleVideos, undefined);
  assert.equal(await publicJob(db, id), null, "pending listings stay private");
  // The review agent sees the links.
  const queued = (await agentReviewQueue(db)).jobs.find(row => row.id === id);
  assert.match(String((queued as Record<string, unknown> | undefined)?.example_videos), /bbbbbbbbbbb/);

  await review(id);
  assert.equal(parseExampleVideos((await publicJob(db, id))?.example_videos)[0].url, canonical("bbbbbbbbbbb"));

  const { removedVideoFiles } = await review(id, { removeExampleVideos: true });
  assert.deepEqual(removedVideoFiles, [file]);
  assert.equal((await job(id))!.example_videos, null);
});

test("posting again brings the links and notes back into the form", async () => {
  const id = await submit("u-relist", { exampleVideos: [{ url: YT("ccccccccccc"), note: "Tone" }, { url: YT("ddddddddddd") }] });
  const fields = (await relistDraft(db, id, "u-relist"))!;
  assert.deepEqual(fields.filter(([name]) => name.startsWith("exampleVideo")), [
    ["exampleVideo1", canonical("ccccccccccc")], ["exampleVideoNote1", "Tone"], ["exampleVideo2", canonical("ddddddddddd")],
  ]);
});

test("answering a needs-changes request keeps resolved links and deletes dropped thumbnails", async () => {
  const id = await submit("u-fix", { exampleVideos: [{ url: YT("eeeeeeeeeee") }, { url: YT("fffffffffff") }] });
  const [kept, dropped] = parseExampleVideos((await job(id))!.example_videos);
  await db.prepare("UPDATE board_jobs SET status='needs_changes' WHERE id=?").bind(id).run();
  requests = 0;
  await submit("u-fix", { exampleVideos: [{ url: YT("eeeeeeeeeee"), note: "Now with a note" }] }, id);
  assert.equal(requests, 0, "a link already resolved isn't fetched again");
  assert.deepEqual(parseExampleVideos((await job(id))!.example_videos), [{ ...kept, note: "Now with a note" }]);
  assert.ok(await bucket.get(`job-media/${kept.file}`));
  assert.equal(await bucket.get(`job-media/${dropped.file}`), null);
});

test("a submission that isn't saved leaves no thumbnails behind", async () => {
  for (let i = 0; i < 5; i++) await submit("u-cap");
  const before = (await bucket.list({ prefix: "job-media/" })).objects.length;
  await assert.rejects(() => submit("u-cap", { exampleVideos: [{ url: YT("ggggggggggg") }] }), /Daily submission limit/);
  assert.equal((await bucket.list({ prefix: "job-media/" })).objects.length, before);
});
