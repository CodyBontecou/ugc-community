import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";
import { setAccountList } from "../email-list/store";
import type { DigestSend } from "../email-list/digest";
import { parseWeek } from "./parse";
import { changelogEmail, changelogWeeks, currentChangelogEdition, editionWeeks, sendChangelogBatch, upcomingChangelogEdition } from "./index";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
before(async () => { await applyJobBoardMigrations(db); });
beforeEach(async () => { await db.batch(["email_sends", "email_subscribers"].map(table => db.prepare(`DELETE FROM ${table}`))); });
after(async () => { await mf.dispose(); });

const WEEK = `## For creators

- **Job alerts.** Save a search and get matches by email. [Set one up](/jobs#alerts)
- Plain entry with \`code\`
  continued on the next line.

## For brands

- **Logos.** Add your logo when you post. [Post a job](https://ugc.community/post-job)`;

test("a week parses into creator and brand entries, with a bold lead-in as the title", () => {
  const week = parseWeek("2026-12-07", WEEK);
  assert.equal(week.creators.length, 2);
  assert.equal(week.creators[0].title, "Job alerts.");
  assert.deepEqual(week.creators[0].body, [{ type: "text", text: "Save a search and get matches by email. " }, { type: "link", text: "Set one up", href: "/jobs#alerts" }]);
  assert.equal(week.creators[1].title, "");
  assert.deepEqual(week.creators[1].body.at(-1), { type: "text", text: " continued on the next line." });
  assert.equal(week.brands[0].title, "Logos.");
});

test("anything the page and emails can't render safely fails the build", () => {
  assert.throws(() => parseWeek("2026-12-07", "## For investors\n\n- Hi"), /unknown changelog section/);
  assert.throws(() => parseWeek("2026-12-07", "Intro text\n\n## For creators\n\n- Hi"), /before the first/);
  assert.throws(() => parseWeek("2026-12-07", "## For creators\n\nA paragraph"), /only bullet lists/);
  assert.throws(() => parseWeek("2026-12-07", "## For creators\n\n- [x](javascript:alert(1))"), /site path or https/);
  assert.throws(() => parseWeek("2026-12-07", "## For creators\n\n- [x](//evil.example)"), /site path or https/);
});

test("the bundled changelog parses, and every week starts on a Monday", () => {
  const weeks = changelogWeeks();
  assert.ok(weeks.length > 0);
  for (const week of weeks) assert.equal(new Date(`${week.week}T00:00:00Z`).getUTCDay(), 1, week.week);
});

test("the monthly edition opens the first Thursday at 14:00 UTC for 24 hours and covers the month before", () => {
  // Jan 2027: the 1st is a Friday, so the first Thursday is the 7th.
  assert.equal(currentChangelogEdition(new Date("2027-01-07T13:59:59Z")), null);
  assert.deepEqual(currentChangelogEdition(new Date("2027-01-07T14:00:00Z")), { edition: "changelog-2026-12", month: "2026-12", start: new Date("2027-01-07T14:00:00Z") });
  assert.equal(currentChangelogEdition(new Date("2027-01-08T14:00:00Z")), null);
  // Thursday Oct 1 2026 is itself the first Thursday.
  assert.equal(currentChangelogEdition(new Date("2026-10-01T15:00:00Z"))?.month, "2026-09");
  assert.equal(upcomingChangelogEdition(new Date("2026-12-08T00:00:00Z")).edition, "changelog-2026-12");
  assert.equal(upcomingChangelogEdition(new Date("2026-12-03T15:00:00Z")).edition, "changelog-2026-11", "inside the window it's the one sending");
});

const weeks = [
  parseWeek("2026-11-30", "## For creators\n\n- **Old.** From November."),
  parseWeek("2026-12-07", WEEK),
  parseWeek("2026-12-14", "## For creators\n\n- **Later.** Second December week."),
  parseWeek("2027-01-04", "## For brands\n\n- **Next month.** Not in December's edition."),
];
const DECEMBER = { edition: "changelog-2026-12", month: "2026-12", start: new Date("2027-01-07T14:00:00Z") };

test("an edition takes the weeks starting in its month that have entries for the audience, oldest first", () => {
  assert.deepEqual(editionWeeks(DECEMBER, "creators", weeks).map(w => w.week), ["2026-12-07", "2026-12-14"]);
  assert.deepEqual(editionWeeks(DECEMBER, "brands", weeks).map(w => w.week), ["2026-12-07"]);
});

test("the email shows only its audience's entries, with absolute escaped links and the list footer", () => {
  const email = changelogEmail({ audience: "creators", edition: DECEMBER, weeks: editionWeeks(DECEMBER, "creators", weeks), unsubscribeUrl: "https://ugc.community/email/unsubscribe?token=t", preferencesUrl: "https://ugc.community/dashboard/settings#email", signedUpAt: "2026-12-01T00:00:00Z", postalAddress: "1 Main St" });
  assert.equal(email.subject, "What’s new on ugc.community in December: 3 updates for creators");
  assert.match(email.html, /href="https:\/\/ugc\.community\/jobs#alerts"/);
  assert.doesNotMatch(email.html, /Logos\./, "brand entries stay out of the creators' email");
  assert.match(email.text, /Set one up \(https:\/\/ugc\.community\/jobs#alerts\)/);
  assert.match(email.text, /1 Main St/);
  assert.match(email.html, /changelog\?for=creators/);
});

const recorder = () => {
  const sent: Parameters<DigestSend>[0][] = [];
  const send: DigestSend = async message => { sent.push(message); return `id-${sent.length}`; };
  return { sent, send };
};

test("each list gets its audience's edition once, only inside the window and only with a postal address", async () => {
  await setAccountList(db, { id: "u1", email: "creator@example.com", emailVerified: true }, "jobs", true, "settings", new Date("2026-12-20T00:00:00Z"));
  await setAccountList(db, { id: "u2", email: "brand@example.com", emailVerified: true }, "creators", true, "settings", new Date("2026-12-20T00:00:00Z"));
  const { sent, send } = recorder(), now = new Date("2027-01-07T14:10:00Z");
  assert.equal((await sendChangelogBatch(db, send, { list: "jobs", postalAddress: "1 Main St", weeks, now: new Date("2027-01-06T14:10:00Z") })).status, "outside-window");
  assert.equal((await sendChangelogBatch(db, send, { list: "jobs", postalAddress: "", weeks, now })).status, "no-postal-address");
  assert.equal((await sendChangelogBatch(db, send, { list: "jobs", postalAddress: "1 Main St", weeks, now })).status, "sent");
  assert.equal((await sendChangelogBatch(db, send, { list: "creators", postalAddress: "1 Main St", weeks, now })).status, "sent");
  assert.equal((await sendChangelogBatch(db, send, { list: "jobs", postalAddress: "1 Main St", weeks, now: new Date("2027-01-07T14:20:00Z") })).status, "sent");
  assert.deepEqual(sent.map(m => [m.to, m.subject.endsWith("for creators") ? "creators" : "brands"]), [["creator@example.com", "creators"], ["brand@example.com", "brands"]], "once each, never twice");
  assert.ok(sent.every(m => m.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click"));
});

test("a month with nothing for an audience sends that list nothing", async () => {
  await setAccountList(db, { id: "u2", email: "brand@example.com", emailVerified: true }, "creators", true, "settings", new Date("2026-11-01T00:00:00Z"));
  const { sent, send } = recorder();
  // November's only week has creator entries, none for brands.
  const result = await sendChangelogBatch(db, send, { list: "creators", postalAddress: "1 Main St", weeks, now: new Date("2026-12-03T15:00:00Z") });
  assert.equal(result.status, "skipped");
  assert.equal(sent.length, 0);
});
