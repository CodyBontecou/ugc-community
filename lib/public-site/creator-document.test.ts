import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { publicCreator, saveCreatorProfile, saveCreatorRates } from "../job-board/profiles";
import { profileCommunity } from "../job-board/profile-community";
import { publicBrand } from "../job-board/profile-brand";
import { publicCreatorDocument } from "./creator-document";
import { publicCreatorPage } from "./creator-page";
import { publicCreatorSlug, publicDocumentRequest } from "./request";

const ASSETS = { css: "", fonts: [], htmlClass: "", script: "/public-site/browser-test.js" };
const profile = (name: string, searchable = true) => ({ name, headline: "Beauty UGC creator", bio: "Honest product demos for skincare brands.\nShot at home.", location: "Austin, TX",
  niches: "beauty, skincare", availability: "Booking January", instagram: "https://instagram.com/example", tiktok: "", youtube: "", portfolio: "", searchable });

test("signed-out creator profiles go to the public Worker; signed-in visitors, sub-pages and client navigations stay on Next", () => {
  const page = (path: string, headers: Record<string, string> = {}) => new Request("https://ugc.community" + path, { headers });
  assert.equal(publicCreatorSlug(page("/ugc-creators/maya-lopez-4k9x2a")), "maya-lopez-4k9x2a");
  assert.equal(publicDocumentRequest(page("/ugc-creators/maya-lopez-4k9x2a?utm_source=google")), true);
  assert.equal(publicCreatorSlug(page("/ugc-creators/maya", { Cookie: "__Secure-better-auth.session_token=x" })), null);
  assert.equal(publicDocumentRequest(page("/ugc-creators/maya", { Cookie: "better-auth.session_token=x" })), false);
  for (const path of ["/ugc-creators", "/ugc-creators/maya/kit", "/ugc-creators/Maya", "/ugc-creators/maya/", "/ugc-creators/" + "a".repeat(61)]) assert.equal(publicDocumentRequest(page(path)), false, path);
  for (const headers of [{ RSC: "1" }, { "Next-Router-Prefetch": "1" }, { Accept: "text/markdown" }] as Record<string, string>[]) assert.equal(publicDocumentRequest(page("/ugc-creators/maya", headers)), false);
  assert.equal(publicDocumentRequest(new Request("https://ugc.community/ugc-creators/maya", { method: "POST" })), false);
});

test("the Worker profile has the Next page's data and markup, and hands creators it can't render to Next", async () => {
  const mf = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('x')}}", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
  try {
    const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
    await applyJobBoardMigrations(db);
    for (const id of ["maya", "space", "calendar", "hidden"])
      await db.prepare("INSERT INTO users (id, name, email, email_verified, created_at, updated_at, status) VALUES (?, ?, ?, 1, 0, 0, 'active')").bind(id, id, `${id}@example.com`).run();
    await saveCreatorProfile(db, "maya", profile("Maya <b>Lopez</b>"));
    await saveCreatorRates(db, "maya", { rates: { oneVideo: 150, bundle3: 400, rawFootage: 50 }, visibility: "public" });
    await db.prepare("UPDATE board_creator_profiles SET photo_file=?, accent='rose' WHERE user_id='maya'").bind("a".repeat(32) + ".jpg").run();
    const item = (id: string, title: string, formats: string[], position: number, featured = 0) => db.prepare(`INSERT INTO creator_portfolio_items (id, user_id, kind, url, platform, media_file, title, formats_json, featured, position, created_at, updated_at)
      VALUES (?, 'maya', 'link', ?, 'tiktok', NULL, ?, ?, ?, ?, 0, 0)`).bind(id, `https://www.tiktok.com/@maya/video/${position}`, title, JSON.stringify(formats), featured, position).run();
    await item("v1", "Serum hook", ["Hook"], 0, 1);
    await item("v2", "Cleanser unboxing", ["Unboxing", "Hook"], 1);
    await item("v3", "Night routine", ["GRWM"], 2);
    for (const id of ["space", "calendar"]) await saveCreatorProfile(db, id, profile(`Creator ${id}`));
    await saveCreatorProfile(db, "hidden", profile("Hidden", false));
    await db.prepare("INSERT INTO creator_spaces (user_id, html, css, enabled, updated_at) VALUES ('space', '<p>hi</p>', '', 1, 0)").run();
    await db.prepare("INSERT INTO board_creator_availability (user_id, timezone, weekly_json, shared, updated_at) VALUES ('calendar', 'America/Chicago', '{}', 1, 0)").run();
    const slugOf = async (id: string) => (await db.prepare("SELECT public_slug FROM board_creator_profiles WHERE user_id=?").bind(id).first<{ public_slug: string }>())!.public_slug;
    const slug = await slugOf("maya");

    // Same data as the Next page's loaders (zod-parsed profile, community, brand kit).
    const next = (await publicCreator(db, slug))!;
    const page = (await publicCreatorPage(db, slug))!;
    assert.deepEqual(page.creator, { profile: next.profile, slug: next.slug, updatedAt: next.updatedAt });
    assert.deepEqual(page.community, await profileCommunity(db, next.userId, next.profile, "public"));
    assert.deepEqual(page.brand, await publicBrand(db, next.userId));

    const response = (await publicCreatorDocument({ JOB_BOARD: db }, ASSETS, slug))!;
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const html = await response.text();
    for (const part of [`<link rel="canonical" href="https://ugc.community/ugc-creators/${slug}"`, '<meta property="og:type" content="profile"/>', '"@type":"ProfilePage"',
      "Maya &lt;b&gt;Lopez&lt;/b&gt;: Beauty UGC creator — UGC creator", "All UGC creators", "Booking January", "Post a free job", `href="/ugc-creators/${slug}/kit"`,
      "Videos from", "$150", "Bundle of 3 videos", "Serum hook", 'data-portfolio-format="Hook"', 'data-formats="Unboxing|Hook"',
      'data-community-report="portfolio_item"', 'data-report-id="v2"', "“Cleanser unboxing” on Maya &lt;b&gt;Lopez&lt;/b&gt;’s profile",
      'data-community-report="profile_images"', "/profile-media/" + "a".repeat(32) + ".jpg", "/public-site/browser-test.js"])
      assert.ok(html.includes(part), part);
    assert.ok(!html.includes("<b>Lopez</b>"), "the name is escaped");
    assert.doesNotMatch(html, /static\/chunks|self\.__next|data-analytics-own-profile/);

    // Rates the creator keeps for applications don't show.
    await saveCreatorRates(db, "maya", { rates: { oneVideo: 150 }, visibility: "applications" });
    assert.ok(!(await (await publicCreatorDocument({ JOB_BOARD: db }, ASSETS, slug))!.text()).includes("$150"));

    // Next renders these: a custom space or shared calendar, unlisted or unknown creators, unreadable profiles.
    for (const id of ["space", "calendar", "hidden"]) assert.equal(await publicCreatorDocument({ JOB_BOARD: db }, ASSETS, await slugOf(id)), null, id);
    assert.equal(await publicCreatorDocument({ JOB_BOARD: db }, ASSETS, "missing-123456"), null);
    await db.prepare("UPDATE board_creator_profiles SET profile_json='{' WHERE user_id='maya'").run();
    assert.equal(await publicCreatorDocument({ JOB_BOARD: db }, ASSETS, slug), null);
  } finally { await mf.dispose(); }
});
