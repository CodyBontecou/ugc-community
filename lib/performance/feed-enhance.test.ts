import { test } from "node:test";
import assert from "node:assert/strict";
import { feedTarget, payFormUrl } from "../public-site/feed-enhance";
import { PAY_STOPS } from "../job-board/pay";

// The feed swaps in place only for links and searches that stay on the same page.
test("feed links on the same page swap in place; other pages navigate normally", () => {
  const here = { origin: "https://ugc.community", pathname: "/jobs" };
  assert.equal(feedTarget("/jobs?tag=tiktok#jobs", here)?.href, "https://ugc.community/jobs?tag=tiktok");
  assert.equal(feedTarget("?sort=pay", here)?.href, "https://ugc.community/jobs?sort=pay");
  assert.equal(feedTarget("/ugc-jobs/tiktok", here), null);
  assert.equal(feedTarget("/jobs/abc123", here), null);
  assert.equal(feedTarget("https://example.com/jobs", here), null);
  assert.equal(feedTarget("/?tag=tiktok#jobs", { ...here, pathname: "/" })?.href, "https://ugc.community/?tag=tiktok");
});

// The pay slider submits stops; the feed URL carries dollars, and the slider's ends mean no limit.
test("the pay slider form becomes a min/max dollar URL", () => {
  const form = (entries: [string, string][]) => { const data = new FormData(); for (const [k, v] of entries) data.append(k, v); return data; };
  const url = () => new URL("https://ugc.community/jobs");
  assert.equal(payFormUrl(url(), form([["tag", "tiktok"], ["minStep", "4"], ["maxStep", "10"]])).search, "?tag=tiktok&min=100&max=500");
  assert.equal(payFormUrl(url(), form([["minStep", "0"], ["maxStep", String(PAY_STOPS.length - 1)]])).search, "", "full range is no filter");
  assert.equal(payFormUrl(url(), form([["minStep", "7"], ["maxStep", "20"]])).search, "?min=250");
  assert.equal(payFormUrl(url(), form([["minStep", "10"], ["maxStep", "4"]])).search, "?min=100&max=500", "crossed thumbs are swapped");
});
