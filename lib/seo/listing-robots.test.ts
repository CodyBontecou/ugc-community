import { test } from "node:test";
import assert from "node:assert/strict";
import { publicDocument } from "../public-site/response";
import { listingRobotsMetadata } from "./listing-robots";
import { EMPTY_BOARD_GUIDES } from "../../components/job-board/feed-view";
import sitemap from "../../app/sitemap";

// Search Console reported /jobs?pay=cash, /?pay=cash and /jobs?q=skincare as
// soft 404s: filtered listings rendered an empty page with a 200.
const assets = { css: "", fonts: [], htmlClass: "", script: "/public-site/browser-test.js" };
function board(total: number) {
  const job = { id: "fixture", title: "Skincare UGC video", company: "Fixture", description: "A public brief", compensation_type: "cash", compensation_text: "$500", published_at: "2026-10-25T00:00:00Z", application_url: "https://example.com/apply" };
  const statement = { bind: () => statement, first: async () => ({ total, cash: total, nextClosing: null, nextFeatureEnd: null }), all: async () => ({ results: total ? [job] : [] }) };
  return { JOB_BOARD: { prepare: () => statement }, __ugcPublicRender: { ready: false, validUntil: 0 } } as unknown as CloudflareEnv;
}
async function render(path: string, total: number) {
  return (await publicDocument(new Request("https://ugc.community" + path), board(total), assets)).text();
}
const robots = (html: string) => html.match(/<meta name="robots" content="([^"]+)"/)?.[1];
const canonical = (html: string) => html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

test("searched, filtered and paginated listings are noindex,follow with the unfiltered canonical", async () => {
  for (const total of [0, 1]) {
    for (const [path, base] of [["/jobs?pay=cash", "/jobs"], ["/jobs?pay=mixed", "/jobs"], ["/jobs?q=skincare", "/jobs"], ["/jobs?q=skincare&pay=cash", "/jobs"], ["/jobs?page=2", "/jobs"], ["/?pay=cash", "/"], ["/?q=skincare", "/"]]) {
      const html = await render(path, total);
      assert.equal(robots(html), "noindex,follow", `${path} with ${total} jobs`);
      assert.equal(canonical(html), "https://ugc.community" + base, path);
    }
  }
});

test("unfiltered listings stay indexable, tracking parameters included, and an empty board explains itself", async () => {
  for (const path of ["/jobs", "/", "/jobs?utm_source=newsletter", "/?fbclid=abc", "/jobs?q="]) {
    assert.equal(robots(await render(path, 1)), undefined, path);
    assert.equal(robots(await render(path, 0)), undefined, path);
  }
  for (const path of ["/jobs", "/"]) {
    const full = await render(path, 1), empty = await render(path, 0);
    assert.match(empty, /New opportunities are on the way/);
    assert.match(empty, /How the job board works/);
    for (const guide of EMPTY_BOARD_GUIDES) assert.ok(empty.includes(`href="${guide.href}"`), guide.href);
    assert.match(empty, /href="\/tutorials"/);
    assert.doesNotMatch(full, /How the job board works/);
  }
  const noMatch = await render("/jobs?q=skincare", 0);
  assert.match(noMatch, /No jobs match these filters/);
  assert.doesNotMatch(noMatch, /How the job board works/);
});

test("a sorted homepage keeps the feed-first layout, is noindex,follow and keeps the platform in its links", async () => {
  const html = await render("/?platform=tiktok&sort=pay", 1);
  assert.equal(robots(html), "noindex,follow");
  assert.equal(canonical(html), "https://ugc.community/");
  assert.match(html, /aria-label="Sort jobs"/);
  assert.match(html, /href="\/\?platform=tiktok&amp;sort=closing"/, "sort links keep the platform");
  assert.match(html, /href="\/\?platform=tiktok"/, "newest is the default and needs no sort");
  assert.match(html, /href="\/\?platform=instagram&amp;sort=pay"/, "platform pills keep the sort");
  assert.doesNotMatch(html, /No jobs match these filters/, "not the old filtered feed");
});

test("empty-board guide links point to published tutorials in the sitemap", () => {
  const urls = sitemap().map(entry => new URL(entry.url).pathname);
  for (const guide of EMPTY_BOARD_GUIDES) assert.ok(urls.includes(guide.href), guide.href);
});

test("Next page metadata marks only listing variants noindex,follow", () => {
  for (const params of [{ pay: "cash" }, { q: "skincare" }, { q: "skincare", pay: "cash" }, { page: "2" }]) assert.deepEqual(listingRobotsMetadata(params), { index: false, follow: true });
  for (const params of [{}, { q: undefined }, { q: "  " }, { utm_source: "x" }, { fbclid: "y" }]) assert.equal(listingRobotsMetadata(params), undefined, JSON.stringify(params));
  assert.deepEqual(listingRobotsMetadata(new URLSearchParams("pay=cash")), { index: false, follow: true });
  assert.equal(listingRobotsMetadata(new URLSearchParams("utm_medium=email")), undefined);
});
