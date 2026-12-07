import { test } from "node:test";
import assert from "node:assert/strict";
import { cadenceMismatch, statedCadence } from "./cadence";
import { perVideoUsd } from "./pay";

const brief = "We’re hiring US-based UGC creators.\n\nWhat you’d do:\n\nPost 1-2 TikToks a day\nShort, native-feeling content";

test("reads the posting rate a brief states", () => {
  assert.deepEqual(statedCadence(brief), { min: 1, max: 2, per: "day", phrase: "1-2 TikToks a day" });
  assert.deepEqual(statedCadence("You'll make 3 short-form videos per week."), { min: 3, max: 3, per: "week", phrase: "3 short-form videos per week" });
  assert.equal(statedCadence("We need creators posting daily on TikTok.")?.per, "day");
  assert.equal(statedCadence("Morning routine videos featuring our vitamin C serum."), null);
  assert.equal(statedCadence("Our everyday skincare set, 3 videos."), null);
});

test("flags deliverables far from the brief's rate, and only those", () => {
  // AlwaysCoach, 2026-12-06: "1-2 TikToks a day" entered as 4 videos per month.
  assert.equal(cadenceMismatch(brief, 4, "month"), "The brief says “1-2 TikToks a day” (about 30–60 a month), but the deliverables say 4 videos per month.");
  assert.equal(cadenceMismatch(brief, 4, "campaign")?.includes("4 videos in total"), true);
  assert.equal(cadenceMismatch(brief, 2, "day"), null);
  assert.equal(cadenceMismatch(brief, 45, "month"), null);
  assert.equal(cadenceMismatch(brief, 10, "week"), null);
  assert.equal(cadenceMismatch(brief, 200, "month") !== null, true);
  assert.equal(cadenceMismatch("Morning routine videos.", 4, "month"), null);
});

test("pay per video counts every video when videos are per day", () => {
  assert.equal(perVideoUsd("cash", 300, { unit: "per_month", currency: "USD", per: "day", videos: 2 }), 5);
  assert.equal(perVideoUsd("cash", 70, { unit: "per_week", currency: "USD", per: "day", videos: 1 }), 10);
  assert.equal(perVideoUsd("cash", 300, { unit: "per_month", currency: "USD", per: "month", videos: 4 }), 75);
  assert.equal(perVideoUsd("cash", 300, { unit: "per_campaign", currency: "USD", per: "day", videos: 2 }), null);
});
