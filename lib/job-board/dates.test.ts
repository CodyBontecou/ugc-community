import { test } from "node:test";
import assert from "node:assert/strict";
import { formatShortDate } from "./dates";

test("short dates add the year only when it differs from now", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  assert.equal(formatShortDate("2026-12-15T23:59:59.000Z", now), "Dec 15");
  assert.equal(formatShortDate("2027-11-29T23:59:59.000Z", now), "Nov 29, 2027");
});
