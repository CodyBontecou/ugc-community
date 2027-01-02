import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { saveCreatorProfile } from "../job-board/profiles";
import { submitDirectJob } from "../job-board/store";
import { OPEN_ITEMS, openJobs } from "./list-lock";
import { publicDocument } from "./response";

test("a live Featured listing stays visible and doesn't use up an open spot; an ended one does", () => {
  const now = "2027-01-02T00:00:00.000Z";
  const jobs = [{ id: "pin", featured_until: "2027-01-05T00:00:00.000Z" }, ...Array.from({ length: 8 }, (_, i) => ({ id: `j${i}`, featured_until: i ? null : "2026-12-01T00:00:00.000Z" }))];
  assert.deepEqual(openJobs(jobs, now).map(job => job.id), ["pin", "j0", "j1", "j2", "j3", "j4"]);
});

test("signed out, every Worker list holds only the newest few jobs and creators; a session shows them all", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('x')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    await applyJobBoardMigrations(db);
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) {
      const id = await submitDirectJob(db, { contactEmail: "brand@example.com", company: `Brand ${i}`, title: `Role ${i}`, description: "Make a product video", compensationType: "cash",
        compensationText: "USD $300 per video", cashAmount: 300, deliverables: "One video", eligibility: "US", usageRights: "Organic 30 days", applicationUrl: `https://example.com/apply/${i}`,
        applicationEmail: "", closingAt: new Date(Date.now() + 30 * 86400_000).toISOString() }, { id: `brand${i}`, email: "brand@example.com" });
      await db.prepare("UPDATE board_jobs SET status='published', published_at=? WHERE id=?").bind(new Date(Date.now() - (i + 1) * 3600_000).toISOString(), id).run();
      ids.push(id);
    }
    for (let i = 0; i < 8; i++) {
      await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status) VALUES (?, 'u', ?, 1, 0, 0, 'active')").bind(`u${i}`, `u${i}@example.test`).run();
      await saveCreatorProfile(db, `u${i}`, { name: `Maya ${i}`, headline: "Beauty UGC creator", bio: "Honest product demos.", location: "Austin, TX",
        niches: "beauty", availability: "", instagram: "https://instagram.com/example", tiktok: "", youtube: "", portfolio: "", searchable: true });
    }
    const load = async (path: string, cookie = "") => {
      const html = await (await publicDocument(new Request(`https://ugc.community${path}`, { headers: { Accept: "text/html", ...(cookie ? { Cookie: cookie } : {}) } }), { JOB_BOARD: db }, { css: "", fonts: [], htmlClass: "", script: "/x.js" })).text();
      return { jobs: ids.filter(id => html.includes(`/jobs/${id}`)), creators: new Set(html.match(/\/ugc-creators\/maya-[a-z0-9-]+/g)).size, html };
    };
    // Page 2 would otherwise show the next jobs, so signed-out visitors always get page 1.
    for (const path of ["/", "/jobs", "/jobs?page=2", "/?page=2", "/?pay=cash&page=2"]) {
      const page = await load(path);
      assert.deepEqual(page.jobs, ids.slice(0, OPEN_ITEMS), path);
      assert.match(page.html, /data-list-lock="jobs"/, path);
      assert.doesNotMatch(page.html, /aria-label="Job pagination"/, path);
    }
    const home = await load("/"), member = "__Secure-better-auth.session_token=x";
    assert.equal(home.creators, OPEN_ITEMS);
    assert.match(home.html, /data-list-lock="creators"/);
    const full = await load("/", member);
    assert.deepEqual([full.jobs.length, full.creators], [25, 8]);
    assert.doesNotMatch(full.html, /data-list-lock/);
    assert.equal((await load("/jobs?page=2", member)).jobs.length, 5);
  } finally { await mf.dispose(); }
});
