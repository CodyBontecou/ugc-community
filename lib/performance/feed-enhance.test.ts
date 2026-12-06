import { test } from "node:test";
import assert from "node:assert/strict";
import { feedTarget } from "../public-site/feed-enhance";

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
