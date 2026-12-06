import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import {
  availabilitySchema, emptyAvailability, getAvailability, monthGrid, nextOpening, openChip, publicView, rangesFor,
  saveAvailability, sharedAvailability, shiftMinutes, todayIn, weekdayOf, zoneGap,
} from "./availability";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

// Dec 5 2026, 10:00 in Chicago.
const NOW = new Date("2026-12-05T16:00:00.000Z");

test("dates: Monday-first grid, weekday and today in the creator's zone", () => {
  assert.deepEqual(monthGrid(2026, 12), { lead: 1, days: 31 }, "Dec 1 2026 is a Tuesday");
  assert.deepEqual(monthGrid(2027, 2), { lead: 0, days: 28 });
  assert.equal(weekdayOf("2026-12-14"), 0);
  assert.equal(todayIn("America/Chicago", NOW), "2026-12-05");
  assert.equal(todayIn("Pacific/Auckland", NOW), "2026-12-06", "already tomorrow in Auckland");
});

test("a painted day uses its own hours, then the weekly hours, then 9 to 5", () => {
  const base = { ...emptyAvailability(), days: { "2026-12-14": "open", "2026-12-19": "open", "2026-12-15": "limited", "2026-12-16": "booked" } as const, overrides: { "2026-12-15": [[600, 840]] as [number, number][] } };
  base.weekly[0] = [480, 960];
  assert.deepEqual(rangesFor(base, "2026-12-14"), [[480, 960]], "Monday's weekly hours");
  assert.deepEqual(rangesFor(base, "2026-12-15"), [[600, 840]], "its own hours");
  assert.deepEqual(rangesFor(base, "2026-12-19"), [[540, 1020]], "Saturday is off weekly, so 9 to 5");
  assert.deepEqual(rangesFor(base, "2026-12-16"), [], "booked days have no hours");
});

test("hours convert between zones, including across a daylight-saving change", () => {
  assert.equal(shiftMinutes("2026-12-14", 540, "America/Chicago", "America/New_York"), 600, "9 AM CT is 10 AM ET");
  assert.equal(shiftMinutes("2026-12-14", 540, "America/Chicago", "Europe/London"), 900, "9 AM CST is 3 PM GMT");
  assert.equal(shiftMinutes("2027-03-20", 540, "America/Chicago", "Europe/London"), 840, "US is on DST, UK not yet: 5 hours");
  assert.equal(shiftMinutes("2026-12-14", 1380, "America/Chicago", "America/New_York"), 1440, "11 PM CT is midnight ET, the next day");
  assert.equal(zoneGap("America/New_York", "America/Chicago", NOW), "1 hour ahead of");
  assert.equal(zoneGap("America/Chicago", "America/Chicago", NOW), null);
});

test("the public view drops booked, away and past days, so brands never see why a day is closed", () => {
  const availability = { ...emptyAvailability(), days: { "2026-12-01": "open", "2026-12-14": "open", "2026-12-15": "limited", "2026-12-16": "booked", "2026-12-17": "away", "2027-06-01": "open" } as const };
  const view = publicView(availability, NOW.toISOString(), NOW);
  assert.deepEqual(view.days, { "2026-12-14": "open", "2026-12-15": "limited" });
  assert.equal(JSON.stringify(view).includes("booked") || JSON.stringify(view).includes("away"), false);
  assert.deepEqual(view.next, { key: "2026-12-14", ranges: [[540, 1020]] });
  assert.equal(openChip(view.next, availability.timezone, NOW), "Open Dec 14");
  assert.equal(nextOpening({ ...availability, days: {} }, NOW), null);
});

test("the schema refuses a bad zone, an end before the start and overlapping hours", () => {
  const ok = emptyAvailability();
  assert.equal(availabilitySchema.safeParse(ok).success, true);
  assert.equal(availabilitySchema.safeParse({ ...ok, timezone: "Mars/Olympus" }).success, false);
  assert.equal(availabilitySchema.safeParse({ ...ok, overrides: { "2026-12-14": [[600, 540]] } }).success, false);
  assert.equal(availabilitySchema.safeParse({ ...ok, overrides: { "2026-12-14": [[540, 720], [690, 900]] } }).success, false);
  assert.equal(availabilitySchema.safeParse({ ...ok, overrides: { "2026-12-14": [[540, 720], [780, 900]] } }).success, true);
});

test("saving keeps past days as they were and drops hours from days that aren't open", async () => {
  await saveAvailability(db, "creator-1", { ...emptyAvailability(), days: { "2026-12-01": "open", "2026-12-14": "open" } }, new Date("2026-11-30T16:00:00Z"));
  const saved = await saveAvailability(db, "creator-1", {
    ...emptyAvailability(), shared: true,
    days: { "2026-12-01": "away", "2026-12-15": "booked", "2026-12-16": "open" },
    overrides: { "2026-12-15": [[600, 720]], "2026-12-16": [[780, 900], [600, 720]] },
  }, NOW);
  assert.deepEqual(saved.availability.days, { "2026-12-01": "open", "2026-12-15": "booked", "2026-12-16": "open" }, "Dec 1 is past, Dec 14 was cleared");
  assert.deepEqual(saved.availability.overrides, { "2026-12-16": [[600, 720], [780, 900]] }, "sorted; the booked day's hours dropped");
  assert.deepEqual((await getAvailability(db, "creator-1"))?.availability, saved.availability);
  assert.deepEqual((await sharedAvailability(db, "creator-1", NOW))?.days, { "2026-12-16": "open" });
  await saveAvailability(db, "creator-1", { ...saved.availability, shared: false }, NOW);
  assert.equal(await sharedAvailability(db, "creator-1", NOW), null, "not shared, nothing public");
  assert.equal(await sharedAvailability(db, "nobody", NOW), null);
});

test("profile pages and application emails get the calendar line only while it is shared", async () => {
  const { saveCreatorProfile } = await import("./profiles");
  const { availabilityPath, emailCalendar, profileCalendar } = await import("./availability-links");
  const { applicationEmailContent } = await import("./application-email");
  const profile = await saveCreatorProfile(db, "creator-2", { name: "Maya Rivera", headline: "Skincare UGC creator", bio: "Calm, natural-light routines filmed at home.", location: "", niches: "", availability: "", instagram: "https://instagram.com/maya", tiktok: "", youtube: "", portfolio: "" });
  assert.equal(await profileCalendar(db, "creator-2", NOW), null, "no calendar yet");
  await saveAvailability(db, "creator-2", { ...emptyAvailability(), shared: true, days: { "2026-12-14": "open" } }, NOW);
  assert.deepEqual(await profileCalendar(db, "creator-2", NOW), { chip: "Open Dec 14", href: `/creator-profile/${profile.shareId}/availability` });
  assert.equal(availabilityPath({ shareId: "s", searchable: true, publicSlug: "maya-1" }), "/ugc-creators/maya-1/availability");
  const calendar = await emailCalendar(db, "creator-2", "https://ugc.community", NOW);
  assert.equal(calendar?.text, "next opening Mon, Dec 14, 9 AM – 5 PM CT · 2 projects a month");
  const email = applicationEmailContent({ id: "app-1", job_title: "Serum launch", company: "Glow", message: "Hi!" } as never, profile.profile, calendar);
  assert.match(email.text, /Availability: next opening Mon, Dec 14/);
  assert.match(email.html, /see calendar<\/a>/);
  assert.doesNotMatch(applicationEmailContent({ id: "app-1", job_title: "Serum launch", company: "Glow", message: "Hi!" } as never, profile.profile).text, /See calendar/);
});
