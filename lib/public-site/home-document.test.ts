import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { saveCreatorProfile } from "../job-board/profiles";
import { submitDirectJob } from "../job-board/store";
import { publicDocument } from "./response";

// The real homepage is this Worker document (shared from the edge cache), not app/page.tsx.
test("the Worker homepage table ships both views, the toggle and its head script, with no pressed state baked in", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('x')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    await applyJobBoardMigrations(db);
    await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status) VALUES ('u', 'u', 'u@example.test', 1, 0, 0, 'active')").run();
    await saveCreatorProfile(db, "u", { name: "Maya", headline: "Beauty UGC creator", bio: "Honest product demos for skincare brands.", location: "Austin, TX",
      niches: "beauty", availability: "", instagram: "https://instagram.com/example", tiktok: "", youtube: "", portfolio: "", searchable: true });
    // The table (and its toggle) shows once there is a job; an empty board shows its own empty state.
    const job = await submitDirectJob(db, { contactEmail: "brand@example.com", company: "Brand", title: "Role", description: "Make a product video", compensationType: "cash",
      compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US", usageRights: "Organic 30 days", applicationUrl: "https://example.com/apply",
      applicationEmail: "", closingAt: new Date(Date.now() + 30 * 86400_000).toISOString() }, { id: "brand", email: "brand@example.com" });
    await db.prepare("UPDATE board_jobs SET status='published', published_at=? WHERE id=?").bind(new Date(Date.now() - 3600_000).toISOString(), job).run();
    const response = await publicDocument(new Request("https://ugc.community/", { headers: { Accept: "text/html" } }), { JOB_BOARD: db }, { css: "", fonts: [], htmlClass: "", script: "/x.js" });
    const html = await response.text();
    for (const part of ["ugc.homeView", 'data-home-view-choice="jobs"', 'data-home-view-choice="creators"', 'data-home-panel="creators"', 'href="/ugc-creators/maya-', 'href="/ugc-creators"'])
      assert.ok(html.includes(part), part);
    // The head script presses the right button before paint; a baked-in value would be wrong for half the visitors.
    assert.doesNotMatch(html, /<button[^>]*data-home-view-choice="[a-z]+"[^>]*aria-pressed|<button[^>]*aria-pressed[^>]*data-home-view-choice/);
    assert.ok(html.indexOf("ugc.homeView") < html.indexOf("<body"), "the script runs in <head>, before first paint");
    // The session cookie is HttpOnly: the Worker tells the header script whether to look the user up.
    assert.match(html, /<a id="public-account" href="\/sign-in" data-session="0"/);
    const signedIn = await publicDocument(new Request("https://ugc.community/", { headers: { Accept: "text/html", Cookie: "__Secure-better-auth.session_token=x" } }), { JOB_BOARD: db }, { css: "", fonts: [], htmlClass: "", script: "/x.js" });
    assert.match(await signedIn.text(), /<a id="public-account" href="\/sign-in" data-session="1"/);
  } finally { await mf.dispose(); }
});
