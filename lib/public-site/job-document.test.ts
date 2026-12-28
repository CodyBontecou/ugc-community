import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { submitDirectJob } from "../job-board/store";
import { publicJobDocument } from "./response";
import { publicDocumentRequest, publicJobId } from "./request";

const ASSETS = { css: "", fonts: [], htmlClass: "", script: "/public-site/browser-test.js" };

test("signed-out job pages go to the public Worker; signed-in visitors, client navigations and sub-pages stay on Next", () => {
  const page = (path: string, headers: Record<string, string> = {}) => new Request("https://ugc.community" + path, { headers });
  assert.equal(publicJobId(page("/jobs/8d5d2c2b-5267-4fed-b0cd-aa9d410b2099")), "8d5d2c2b-5267-4fed-b0cd-aa9d410b2099");
  assert.equal(publicDocumentRequest(page("/jobs/8d5d2c2b-5267-4fed-b0cd-aa9d410b2099?utm_source=chatgpt.com")), true);
  for (const cookie of ["better-auth.session_token=x", "a=1; __Secure-better-auth.session_token=x"]) {
    assert.equal(publicJobId(page("/jobs/abc", { Cookie: cookie })), null);
    assert.equal(publicDocumentRequest(page("/jobs/abc", { Cookie: cookie })), false);
  }
  for (const path of ["/jobs/abc/apply", "/jobs/abc/", "/jobs/a.b", "/jobs/" + "a".repeat(65)]) assert.equal(publicDocumentRequest(page(path)), false, path);
  for (const headers of [{ RSC: "1" }, { "Next-Router-Prefetch": "1" }, { Accept: "text/markdown" }] as Record<string, string>[]) assert.equal(publicDocumentRequest(page("/jobs/abc", headers)), false);
});

test("the Worker job page renders the full brief, the signed-out apply pop-up and the job's structured data", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('x')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    await applyJobBoardMigrations(db);
    const terms = { contactEmail: "brand@example.com", company: "Brand", description: "Make a product video <b>now</b>", compensationType: "cash" as const,
      compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US", usageRights: "Organic 30 days",
      closingAt: new Date(Date.now() + 30 * 86400_000).toISOString() };
    const link = await submitDirectJob(db, { ...terms, title: "Link role", applicationUrl: "https://example.com/apply", applicationEmail: "" }, { id: "brand", email: "brand@example.com" });
    const quick = await submitDirectJob(db, { ...terms, title: "Quick role", applicationUrl: "https://example.com/apply", applicationEmail: "" }, { id: "brand", email: "brand@example.com" });
    await db.prepare("UPDATE board_jobs SET application_email='jobs@example.com' WHERE id=?").bind(quick).run();
    const hidden = await submitDirectJob(db, { ...terms, title: "Pending role", applicationUrl: "https://example.com/apply", applicationEmail: "" }, { id: "brand", email: "brand@example.com" });
    await db.prepare("UPDATE board_jobs SET status='published', published_at=?, applicant_countries=? WHERE id IN (?, ?)").bind(new Date(Date.now() - 3600_000).toISOString(), '["US"]', link, quick).run();

    const response = await publicJobDocument({ JOB_BOARD: db }, ASSETS, link);
    assert.ok(response);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const html = await response.text();
    for (const part of ["<title>Link role at Brand — UGC job</title>", `<link rel="canonical" href="https://ugc.community/jobs/${link}"`, '"@type":"JobPosting"',
      "The brief from Brand", `data-analytics-job-id="${link}"`, `href="/go/${link}"`, `data-report-job="${link}"`, "data-share", "Get the next job like this", "/public-site/browser-test.js"])
      assert.ok(html.includes(part), part);
    assert.ok(!html.includes("<b>now</b>"), "the brief is escaped");
    assert.doesNotMatch(html, /static\/chunks|self\.__next/);

    const quickHtml = await (await publicJobDocument({ JOB_BOARD: db }, ASSETS, quick))!.text();
    assert.ok(quickHtml.includes('data-open-dialog="apply-dialog"') && quickHtml.includes('id="apply-dialog"'), "quick apply opens the pop-up");
    assert.ok(quickHtml.includes("Start your application") && quickHtml.includes(`href="/jobs/${quick}/apply"`), "signed out: straight to the application, confirmed by email at the end");

    // Past its closing date: the page stays, marked closed, with no apply, no JobPosting markup and noindex.
    await db.prepare("UPDATE board_jobs SET closing_at=? WHERE id=?").bind(new Date(Date.now() - 86400_000).toISOString(), quick).run();
    const closed = await publicJobDocument({ JOB_BOARD: db }, ASSETS, quick);
    assert.equal(closed?.status, 200);
    const closedHtml = await closed!.text();
    for (const part of ["<title>Closed: Quick role at Brand — UGC job</title>", '<meta name="robots" content="noindex, follow"/>', "data-job-closed", "This job is closed",
      'href="/jobs"', "Open UGC jobs you can apply to now", `href="/jobs/${link}"`, "The brief from Brand (closed)", "Get the next job like this"])
      assert.ok(closedHtml.includes(part), part);
    for (const part of ['"@type":"JobPosting"', 'id="apply-dialog"', "data-open-dialog", `/jobs/${quick}/apply`, `href="/go/${quick}"`, "Apply now", "/api/job-board/saved"])
      assert.ok(!closedHtml.includes(part), part);
    assert.ok(!html.includes('name="robots"'), "an open job stays indexable");

    // Not public (pending review, unknown): Next answers with its 404.
    assert.equal(await publicJobDocument({ JOB_BOARD: db }, ASSETS, hidden), null);
    assert.equal(await publicJobDocument({ JOB_BOARD: db }, ASSETS, "missing"), null);
  } finally { await mf.dispose(); }
});
