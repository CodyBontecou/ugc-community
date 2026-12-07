import { test } from "node:test";
import assert from "node:assert/strict";
import { maxPayValue, minPayValue, payRange, payRangeLabel, payStop, PAY_STOPS } from "./pay";
import { feedFilters } from "../public-site/feed";

const query = (params: Record<string, string>) => (key: string) => params[key] || "";

test("pay filters accept whole dollars from the slider's range", () => {
  assert.equal(minPayValue("250"), 250);
  assert.equal(minPayValue("0"), null);
  assert.equal(minPayValue("10001"), null);
  assert.equal(minPayValue("12.5"), null);
  assert.equal(maxPayValue("10000"), null, "the top of the slider means no maximum");
  assert.equal(maxPayValue("500"), 500);
});

test("the slider reads dollars or stops, and swaps a min above the max", () => {
  assert.deepEqual(payRange(query({ min: "100", max: "500" })), { minPay: 100, maxPay: 500 });
  assert.deepEqual(payRange(query({ minStep: "4", maxStep: String(PAY_STOPS.length - 1) })), { minPay: 100, maxPay: null });
  assert.deepEqual(payRange(query({ min: "500", max: "100" })), { minPay: 100, maxPay: 500 });
  assert.deepEqual(feedFilters({ min: "250", max: "1000" }).maxPay, 1000);
  assert.equal(PAY_STOPS[payStop(260)], 250);
});

test("pay range labels", () => {
  assert.equal(payRangeLabel(100, 500), "$100–$500 per video");
  assert.equal(payRangeLabel(2500, null), "$2,500+ per video");
  assert.equal(payRangeLabel(null, 500), "Up to $500 per video");
  assert.equal(payRangeLabel(null, null), "Any amount");
});
