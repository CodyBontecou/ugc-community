#!/usr/bin/env node
// Measures how creators apply: quick apply on ugc.community versus the brand's own site.
// Read-only queries against the production JOB_BOARD D1 database through wrangler; nothing is written there.
//
//   node scripts/measure-apply-funnel.mjs                          # last 14 days
//   node scripts/measure-apply-funnel.mjs --since 2026-12-06 --until 2026-12-17
//   node scripts/measure-apply-funnel.mjs --staging                # staging database instead
//
// Prints a summary and saves it to .perf/apply-funnel-<time>.json (gitignored), so before/after numbers for
// apply changes can go in PR descriptions. What each number means is in docs/analytics.md ("Apply funnel").
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1]; };
const day = value => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Use YYYY-MM-DD, got ${value}`); return value; };
const until = day(flag("--until") ?? new Date().toISOString().slice(0, 10));
const since = day(flag("--since") ?? new Date(Date.parse(until) - 14 * 86400_000).toISOString().slice(0, 10));
const staging = args.includes("--staging");
// The window is [since 00:00Z, until 24:00Z).
const from = `${since}T00:00:00.000Z`;
const to = new Date(Date.parse(until) + 86400_000).toISOString();
const lit = value => `'${String(value).replace(/'/g, "''")}'`;

function query(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "JOB_BOARD", "--remote", "--json", ...(staging ? ["--env", "staging"] : []), "--command", sql],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(out)[0].results;
}
const tableExists = name => query(`SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name=${lit(name)}`).length > 0;
const columnExists = (table, column) => query(`SELECT 1 AS ok FROM pragma_table_info(${lit(table)}) WHERE name=${lit(column)}`).length > 0;

const QUICK = "(COALESCE(TRIM(j.application_email),'')<>'')";
const LISTED = "j.status IN ('published','closed') AND j.published_at IS NOT NULL";

// 1. Supply: listings that went live in the window, by how creators apply. The share with quick apply is the
//    number the post-job default is meant to move.
const newListings = query(`SELECT ${QUICK} AS quick, (COALESCE(TRIM(j.application_url),'')<>'') AS own_page, COUNT(*) AS n
  FROM board_jobs j WHERE ${LISTED} AND j.published_at>=${lit(from)} AND j.published_at<${lit(to)} GROUP BY 1,2`);
const sum = (rows, test) => rows.filter(test).reduce((total, row) => total + Number(row.n), 0);
const published = sum(newListings, () => true);
const supply = {
  published, quickApply: sum(newListings, r => r.quick), ownPageOnly: sum(newListings, r => !r.quick),
  quickApplyShare: published ? sum(newListings, r => r.quick) / published : null,
};

// 2. Outcomes for listings that were live at any point in the window: server-counted clicks to the brand's site
//    (complete, bots excluded) and sent quick-apply applications (complete).
const outcomes = query(`SELECT ${QUICK} AS quick, COUNT(*) AS listings,
  COALESCE(SUM((SELECT SUM(c.clicks) FROM board_apply_clicks c WHERE c.job_id=j.id AND c.day>=${lit(since)} AND c.day<=${lit(until)})),0) AS site_clicks,
  COALESCE(SUM((SELECT COUNT(*) FROM board_applications a WHERE a.job_id=j.id AND a.status='sent' AND a.created_at>=${lit(from)} AND a.created_at<${lit(to)})),0) AS applications,
  COALESCE(SUM((SELECT COUNT(DISTINCT a.user_id) FROM board_applications a WHERE a.job_id=j.id AND a.status='sent' AND a.created_at>=${lit(from)} AND a.created_at<${lit(to)})),0) AS applicants
  FROM board_jobs j WHERE ${LISTED} AND j.published_at<${lit(to)} AND (j.closing_at IS NULL OR j.closing_at>=${lit(from)}) GROUP BY 1`);
const byMode = Object.fromEntries(["quick", "ownPage"].map(mode => {
  const row = outcomes.find(r => Boolean(r.quick) === (mode === "quick")) ?? { listings: 0, site_clicks: 0, applications: 0, applicants: 0 };
  const listings = Number(row.listings);
  return [mode, {
    listings, siteClicks: Number(row.site_clicks), applications: Number(row.applications), applicants: Number(row.applicants),
    applicationsPerListing: listings ? Number(row.applications) / listings : null, siteClicksPerListing: listings ? Number(row.site_clicks) / listings : null,
  }];
}));

// 3. The quick-apply funnel in sessions. Browser events only exist for visitors who allow analytics, so the steps
//    before sending undercount; application_sent and the draft events are server outcomes and count everyone.
const sessions = (where) => Number(query(`SELECT COUNT(DISTINCT session_id) AS n FROM analytics_events
  WHERE received_at>=${lit(from)} AND received_at<${lit(to)} AND ${where}`)[0]?.n ?? 0);
const count = (where) => Number(query(`SELECT COUNT(*) AS n FROM analytics_events
  WHERE received_at>=${lit(from)} AND received_at<${lit(to)} AND ${where}`)[0]?.n ?? 0);
const funnel = {
  applyClickQuick: sessions(`name='apply_click' AND json_extract(properties,'$.destination')='email'`),
  applyClickOwnPage: sessions(`name='apply_click' AND json_extract(properties,'$.destination')='external'`),
  applyPageViews: sessions(`name='page_view' AND path='/jobs/:id/apply'`),
  formStarts: sessions(`name='form_start' AND path='/jobs/:id/apply'`),
  previews: sessions(`name='application_preview'`),
  draftsSaved: count(`name='application_draft_saved'`),
  draftsConfirmed: count(`name='application_confirmed'`),
  sent: count(`name='application_sent'`),
};

// 4. Brands using the applicant inbox, once it exists.
let inbox = null;
if (columnExists("board_applications", "brand_viewed_at") || columnExists("board_applications", "viewed_at")) {
  const viewed = columnExists("board_applications", "brand_viewed_at") ? "brand_viewed_at" : "viewed_at";
  const status = columnExists("board_applications", "brand_status") ? "brand_status" : null;
  const via = columnExists("board_applications", "brand_status_via");
  const [row] = query(`SELECT COUNT(DISTINCT job_id) AS listings,
    COUNT(DISTINCT CASE WHEN ${viewed} IS NOT NULL AND julianday(${viewed})-julianday(created_at)<=3 THEN job_id END) AS viewed_3d,
    ${status ? `SUM(CASE WHEN ${status} IS NOT NULL AND ${status}<>'new' THEN 1 ELSE 0 END)` : "NULL"} AS status_set,
    ${via ? "SUM(CASE WHEN brand_status_via='email' THEN 1 ELSE 0 END)" : "NULL"} AS set_from_email,
    COUNT(*) AS applications
    FROM board_applications WHERE status='sent' AND created_at>=${lit(from)} AND created_at<${lit(to)}`);
  inbox = { listingsWithApplications: Number(row.listings), openedWithin3Days: Number(row.viewed_3d), applications: Number(row.applications), statusSet: row.status_set === null ? null : Number(row.status_set), setFromEmail: row.set_from_email === null ? null : Number(row.set_from_email) };
} else if (tableExists("board_applicant_status")) {
  inbox = { note: "board_applicant_status exists; extend this script to read it" };
}

const result = { measuredAt: new Date().toISOString(), database: staging ? "staging" : "production", since, until, supply, byMode, funnel, inbox };
const pct = value => value === null ? "n/a" : `${Math.round(value * 100)}%`;
const fixed = value => value === null ? "n/a" : value.toFixed(1);
console.log(`Apply funnel ${since} → ${until} (${result.database})\n`);
console.log(`New listings: ${supply.published}, quick apply ${supply.quickApply} (${pct(supply.quickApplyShare)}), own page only ${supply.ownPageOnly}`);
for (const [mode, label] of [["quick", "Quick apply"], ["ownPage", "Own page only"]]) {
  const m = byMode[mode];
  console.log(`${label.padEnd(14)} ${String(m.listings).padStart(3)} live listings · ${m.applications} applications (${fixed(m.applicationsPerListing)}/listing) · ${m.siteClicks} clicks to site (${fixed(m.siteClicksPerListing)}/listing)`);
}
console.log(`\nQuick-apply funnel (sessions; browser steps count consenting visitors only):`);
console.log(`  Apply clicked ${funnel.applyClickQuick} → apply page ${funnel.applyPageViews} → form started ${funnel.formStarts} → preview ${funnel.previews} → sent ${funnel.sent}`);
if (funnel.draftsSaved || funnel.draftsConfirmed) console.log(`  Signed-out drafts saved ${funnel.draftsSaved} → confirmed ${funnel.draftsConfirmed}`);
console.log(`  (Apply clicked to own page: ${funnel.applyClickOwnPage} sessions)`);
if (inbox) console.log(`\nApplicant inbox: ${JSON.stringify(inbox)}`);

await mkdir(".perf", { recursive: true });
const file = `.perf/apply-funnel-${result.measuredAt.replace(/[:.]/g, "-")}.json`;
await writeFile(file, `${JSON.stringify(result, null, 2)}\n`);
console.log(`\nSaved ${file}`);
