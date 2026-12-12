import { test } from "node:test";
import assert from "node:assert/strict";
import { basePayTip, isGuaranteed, statesPay, titlePay, withPay } from "./listing-tips";

test("tips only listings without guaranteed pay", () => {
  assert.equal(basePayTip("cash"), null);
  assert.equal(basePayTip("mixed"), null);
  for (const type of ["affiliate", "performance_only", "gifted_or_unpaid"]) assert.match(basePayTip(type) || "", /15%/);
  assert.equal(isGuaranteed("mixed"), true);
  assert.equal(isGuaranteed("affiliate"), false);
});

test("writes the pay the way creators scan it", () => {
  assert.equal(titlePay("500", "per_month", "USD"), "$500/month");
  assert.equal(titlePay(16.67, "per_video", "USD"), "$16.67/video");
  assert.equal(titlePay("1500", "per_week", "EUR"), "€1,500/week");
  assert.equal(titlePay("300", "per_campaign", "GBP"), "£300");
  assert.equal(titlePay("40", "per_video", "AUD"), "A$40/video");
  assert.equal(titlePay("", "per_video", "USD"), null);
  assert.equal(titlePay("0", "per_video", "USD"), null);
});

test("sees pay already in a title", () => {
  for (const title of ["Long-term AI creator — $500/month", "Women's Health UGC – $10–15/video", "USD 20 per video", "20 EUR per clip", "£15 a video"]) assert.equal(statesPay(title), true, title);
  for (const title of ["3 TikToks for our new serum", "[URGENT] Looking for UGC Creators!", "Top 10 creators wanted", "2 videos a week"]) assert.equal(statesPay(title), false, title);
});

test("adds the pay to the end of a title", () => {
  assert.equal(withPay("3 TikToks for our new serum", "$150/video"), "3 TikToks for our new serum — $150/video");
  assert.equal(withPay("Creators wanted - ", "$50/video"), "Creators wanted — $50/video");
  assert.equal(withPay("", "$50/video"), "$50/video");
  assert.equal(withPay("x".repeat(195), "$50/video"), null);
});
