// Local test data for QA: `pnpm db:seed:local`. LOCAL ONLY: it writes SQL and applies it with `wrangler d1 execute --local`.
// Re-running replaces the seed rows (ids starting "seed-" and "qa-"), so it is safe to run again after a reset or a pull.
//
// What it makes, so every page type has something real to show:
// - Creators (sign in as them with the QA skill's local-magic-link.sh):
//   maya@example.test    public, portfolio space, shared calendar, applications, saved jobs
//   jordan@example.test  public, fully booked calendar
//   priya@example.test   private profile (share link only, not in the directory)
//   anastasia@example.test public, long name and headline (layout stress), only a portfolio link
//   leo@example.test     public but suspended: must NOT appear anywhere
// - brand@example.test owns Exelo's listings in every status: published + Featured, pending review, needs changes
//   (with questions), rejected, closed. Its published listings have two weeks of views for the posting report.
// - 18 jobs across platforms, niches and pay types, tagged with the app's own inferTags, with company slugs.
// Dates are relative to today, so Featured, highlight and closing dates stay current.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { creatorProfileSchema } from "../lib/job-board/profiles";
import { availabilitySchema, type Availability } from "../lib/job-board/availability";
import { cleanSpace } from "../lib/job-board/profile-space";
import { inferTags } from "../lib/job-board/infer";
import { questionsSchema } from "../lib/job-board/clarifications";

if (process.argv.includes("--remote")) throw new Error("seed-local only writes the local database.");

const now = new Date();
const DAY = 86_400_000;
const iso = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
const dateKey = (days: number) => iso(days).slice(0, 10);
const q = (value: unknown) => value === null || value === undefined ? "NULL" : typeof value === "number" ? String(value) : `'${String(value).replace(/'/g, "''")}'`;
const insert = (table: string, row: Record<string, unknown>, verb = "INSERT OR REPLACE") =>
  `${verb} INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(q).join(", ")});`;
/** Insert or update in place: unlike REPLACE it keeps the row, so rows that cascade from it (sessions) survive a re-seed. */
const upsert = (table: string, row: Record<string, unknown>) => insert(table, row, "INSERT").replace(/;$/,
  ` ON CONFLICT(id) DO UPDATE SET ${Object.keys(row).filter(key => key !== "id").map(key => `${key} = excluded.${key}`).join(", ")};`);
const sql: string[] = [];

// ---- Clear the previous seed --------------------------------------------------------------------------------------
sql.push(
  "DELETE FROM board_job_tags WHERE job_id LIKE 'seed-%' OR job_id LIKE 'qa-%';",
  "DELETE FROM board_job_clarifications WHERE job_id LIKE 'seed-%';",
  "DELETE FROM board_applications WHERE id LIKE 'seed-%';",
  "DELETE FROM board_saved_jobs WHERE user_id LIKE 'seed-%';",
  "DELETE FROM analytics_events WHERE id LIKE 'seed-%';",
  "DELETE FROM board_apply_clicks WHERE job_id LIKE 'seed-%' OR job_id LIKE 'qa-%';",
  "DELETE FROM creator_spaces WHERE user_id LIKE 'seed-%';",
  "DELETE FROM board_creator_availability WHERE user_id LIKE 'seed-%';",
  "DELETE FROM board_creator_profiles WHERE user_id LIKE 'seed-%';",
  "DELETE FROM board_jobs WHERE id LIKE 'seed-%' OR id LIKE 'qa-%';",
);

// ---- Accounts ------------------------------------------------------------------------------------------------------
const users = [
  { id: "seed-maya", name: "Maya Lopez", email: "maya@example.test", role: "creator" },
  { id: "seed-jordan", name: "Jordan Kim", email: "jordan@example.test", role: "creator" },
  { id: "seed-priya", name: "Priya Shah", email: "priya@example.test", role: "creator" },
  { id: "seed-anastasia", name: "Anastasia Wojciechowska-Montgomery", email: "anastasia@example.test", role: "creator" },
  { id: "seed-leo", name: "Leo Martins", email: "leo@example.test", role: "creator", status: "suspended" },
  { id: "seed-brand", name: "Exelo team", email: "brand@example.test", role: "brand" },
];
for (const user of users) sql.push(upsert("users", {
  id: user.id, name: user.name, email: user.email, email_verified: 1, role: user.role, status: user.status || "active",
  created_at: now.getTime() - 30 * DAY, updated_at: now.getTime(), role_chosen_at: now.getTime() - 30 * DAY,
}));

// ---- Creator profiles (validated with the app's schema) ------------------------------------------------------------
const profiles: { user: string; searchable: boolean; slug: string; profile: Record<string, string> }[] = [
  { user: "seed-maya", searchable: true, slug: "maya-lopez-seed01", profile: {
    name: "Maya Lopez", headline: "Skincare and wellness UGC creator based in Austin, TX", location: "Austin, TX", niches: "skincare, wellness, lifestyle",
    availability: "Booking January shoots", bio: "I film calm, well-lit skincare routines and honest first impressions.\n\nThree years of brand work: 120+ videos for DTC beauty brands, usually delivered within 5 days. Raw files included.",
    instagram: "https://instagram.com/example", tiktok: "https://tiktok.com/@example", youtube: "", portfolio: "https://example.com/maya" } },
  { user: "seed-jordan", searchable: true, slug: "jordan-kim-seed02", profile: {
    name: "Jordan Kim", headline: "Tech and gaming UGC: unboxings, setups, app demos", location: "Seattle, WA", niches: "tech, gaming, apps",
    availability: "", bio: "Desk setups, gadget unboxings and app walkthroughs with clear voiceover. I script the hook with you before filming.",
    instagram: "", tiktok: "https://tiktok.com/@example2", youtube: "https://youtube.com/@example", portfolio: "" } },
  { user: "seed-priya", searchable: false, slug: "priya-shah-seed03", profile: {
    name: "Priya Shah", headline: "Food and home UGC creator", location: "London, UK", niches: "food, home",
    availability: "Weekends only", bio: "Cozy kitchen content, recipe reels and product-in-use clips for home brands.",
    instagram: "https://instagram.com/example3", tiktok: "", youtube: "", portfolio: "" } },
  { user: "seed-anastasia", searchable: true, slug: "anastasia-wojciechowska-seed04", profile: {
    name: "Anastasia Wojciechowska-Montgomery", headline: "Fashion, travel and lifestyle UGC creator making try-on hauls, packing guides and slow-living vlogs for independent brands across Europe",
    location: "Lisbon, Portugal", niches: "fashion, travel, lifestyle", availability: "",
    bio: "Long-form and short-form. I shoot on location and deliver vertical and horizontal cuts of every video.", instagram: "", tiktok: "", youtube: "", portfolio: "https://example.com/anastasia" } },
  { user: "seed-leo", searchable: true, slug: "leo-martins-seed05", profile: {
    name: "Leo Martins", headline: "Suspended account: must never be listed", location: "", niches: "fitness",
    availability: "", bio: "If you can read this on a public page, the suspended-account filter is broken.", instagram: "https://instagram.com/example5", tiktok: "", youtube: "", portfolio: "" } },
];
for (const { user, searchable, slug, profile } of profiles) {
  const clean = creatorProfileSchema.parse(profile);
  sql.push(insert("board_creator_profiles", {
    user_id: user, share_id: `seed-share-${user.slice(5)}`, profile_json: JSON.stringify(clean), updated_at: iso(-2),
    searchable: searchable ? 1 : 0, public_slug: slug, searchable_changed_at: iso(-20),
  }));
}

// ---- Maya's portfolio space (sanitized like the editor saves it) ----------------------------------------------------
const space = cleanSpace({
  html: `<section class="hero"><h2>Recent brand work</h2><p>Skincare routines, first impressions and product demos.</p></section>
<div class="grid">${["Glowly serum, 3 x 30s", "Exelo app routine, 12 videos", "Kindred Tea, gifted"].map(item => `<article class="card"><h3>${item.split(",")[0]}</h3><p>${item.split(",").slice(1).join(",").trim()}</p></article>`).join("")}</div>
<p class="note">Rates on request. Usually delivered within 5 days.</p>`,
  css: `.hero{padding:24px;border:1px solid #e5e5e5;border-radius:12px;margin-bottom:16px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}.card{padding:16px;border:1px solid #e5e5e5;border-radius:10px}.note{color:#737373;margin-top:16px}`,
});
sql.push(insert("creator_spaces", { user_id: "seed-maya", html: space.html, css: space.css, enabled: 1, videos_json: "{}", updated_at: now.getTime() - DAY }));

// ---- Calendars -------------------------------------------------------------------------------------------------------
const hours: [number, number] = [9 * 60, 17 * 60];
const calendar = (days: Availability["days"], shared: boolean): Availability =>
  availabilitySchema.parse({ timezone: "America/Chicago", weekly: [hours, hours, hours, hours, hours, null, null], days, overrides: {}, capacity: 2, convert: true, shared });
const mayaDays: Availability["days"] = {};
for (let d = 1; d <= 40; d++) mayaDays[dateKey(d)] = d % 7 === 3 ? "booked" : d % 5 === 0 ? "limited" : d > 20 && d < 25 ? "away" : "open";
const jordanDays: Availability["days"] = {};
for (let d = 0; d <= 45; d++) jordanDays[dateKey(d)] = "booked";
for (const [user, value] of [["seed-maya", calendar(mayaDays, true)], ["seed-jordan", calendar(jordanDays, true)], ["seed-priya", calendar({}, false)]] as const) {
  sql.push(insert("board_creator_availability", {
    user_id: user, timezone: value.timezone, weekly_json: JSON.stringify(value.weekly), days_json: JSON.stringify(value.days),
    overrides_json: JSON.stringify(value.overrides), capacity: value.capacity, convert_times: value.convert ? 1 : 0, shared: value.shared ? 1 : 0, updated_at: iso(-1),
  }));
}

// ---- Jobs ------------------------------------------------------------------------------------------------------------
type Job = {
  id: string; status?: string; company: string; title: string; description: string; type?: string; pay?: number | null; payText?: string;
  deliverables: string; eligibility?: string; usage?: string; email?: string | null; posted: number; closes?: number;
  featured?: boolean; highlight?: boolean; owner?: string; website?: string;
};
const jobs: Job[] = [
  { id: "qa-1", company: "Exelo", title: "Morning routine TikToks", description: "Film short morning routine TikTok clips using our habit app.", pay: 16.67, deliverables: "30 TikTok videos a month, 20-40s", posted: -1, featured: true, owner: "seed-brand", website: "https://example.com/exelo" },
  { id: "qa-2", company: "Glowly", title: "Skincare unboxing reels", description: "Unbox and review our serum in an Instagram Reel.", pay: 150, deliverables: "3 Instagram Reels", eligibility: "Worldwide", usage: "Paid ads 30 days", email: "apply@example.test", posted: -2, featured: true },
  { id: "qa-3", company: "FitPal", title: "Workout app demos", description: "Show a 10 minute workout with the app, filmed for TikTok.", pay: 75, deliverables: "4 TikTok videos a week", posted: 0 },
  { id: "qa-4", company: "Brewhaus", title: "Coffee pour-over shorts", description: "Make a cozy coffee YouTube Short.", type: "gifted_or_unpaid", pay: null, payText: "Free product", deliverables: "1 YouTube Short", posted: -6 },
  { id: "qa-5", company: "Petly", title: "Dog toy review", description: "Review our chew toy with your dog on TikTok.", pay: 40, deliverables: "2 TikTok videos", posted: -4 },
  { id: "qa-6", company: "Nomad Bags", title: "Travel packing hacks", description: "Pack a carry-on with our bag for Instagram Reels.", pay: 220, deliverables: "2 Instagram Reels", usage: "Paid 90 days", posted: -3 },
  { id: "qa-7", company: "Lumo", title: "Desk setup tour", description: "Show your desk with our lamp, tech setup style.", pay: 90, deliverables: "1 TikTok video", posted: -5 },
  { id: "qa-8", company: "Snacko", title: "Snack taste test", description: "Try three snack flavors on camera.", pay: 30, deliverables: "5 TikTok videos", posted: -7 },
  { id: "seed-email", company: "Velvet Studio", title: "Fashion try-on haul (apply with your profile)", description: "Try on three outfits from our winter drop for Instagram Reels and TikTok. Applications go by email through ugc.community.", pay: 120, deliverables: "2 Instagram Reels, 1 TikTok", email: "hiring@example.test", posted: -1, website: "https://example.com/velvet" },
  { id: "seed-highlight", company: "Kindred Tea", title: "Calm tea ritual video", description: "A slow, cozy tea ritual for TikTok. Food and wellness creators welcome.", pay: 60, deliverables: "2 TikTok videos", posted: -2, highlight: true },
  { id: "seed-affiliate", company: "StackPay", title: "Budgeting app walkthrough", description: "Walk through our finance app on YouTube Shorts.", type: "affiliate_commission", pay: null, payText: "20% commission on every sign-up", deliverables: "3 YouTube Shorts", posted: -3 },
  { id: "seed-gaming", company: "Pixel Forge", title: "Indie game first impressions", description: "Play our indie game and share first impressions as YouTube Shorts.", pay: 180, deliverables: "2 YouTube Shorts", posted: -8 },
  { id: "seed-long", company: "The Extraordinarily Long Brand Name Company International", title: "A very long listing title that keeps going to check how cards, tables and rails wrap long text on small phones", description: "Stress test for layouts: long names, long titles, long deliverables on TikTok.", pay: 9999, deliverables: "12 TikTok videos, 6 Instagram Reels, 4 YouTube Shorts, raw footage and three rounds of revisions", posted: -9 },
  { id: "seed-pending", status: "pending_review", company: "Exelo", title: "Habit streak challenge (pending review)", description: "A 7-day habit streak challenge on TikTok.", pay: 25, deliverables: "7 TikTok videos", posted: 0, owner: "seed-brand" },
  { id: "seed-changes", status: "needs_changes", company: "Exelo", title: "App review (needs changes)", description: "Review our app on TikTok.", type: "unspecified", pay: null, payText: "", deliverables: "Some videos", posted: -1, owner: "seed-brand" },
  { id: "seed-rejected", status: "rejected", company: "Exelo", title: "Followers giveaway (rejected)", description: "Post about us to your followers.", type: "gifted_or_unpaid", pay: null, payText: "Exposure", deliverables: "1 post", posted: -10, owner: "seed-brand" },
  { id: "seed-closed", status: "closed", company: "Exelo", title: "Holiday routine series (closed)", description: "Holiday routines for TikTok.", pay: 20, deliverables: "10 TikTok videos", posted: -40, owner: "seed-brand" },
  { id: "seed-closed-2", status: "closed", company: "Snacko", title: "Summer flavors launch (closed)", description: "Launch videos for summer flavors on TikTok.", pay: 35, deliverables: "4 TikTok videos", posted: -60 },
];
const slug = (company: string) => company.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
for (const job of jobs) {
  const status = job.status || "published";
  const type = job.type || "cash";
  const payText = job.payText ?? (job.pay ? `USD $${job.pay} per video` : "");
  const live = status === "published" || status === "closed";
  sql.push(insert("board_jobs", {
    id: job.id, status, company: job.company, title: job.title, description: job.description,
    compensation_type: type, compensation_text: payText, cash_amount: type === "cash" ? job.pay ?? null : null,
    deliverables: job.deliverables, eligibility: job.eligibility || "US creators", usage_rights: job.usage || "Organic 90 days",
    application_url: job.email ? "" : `https://example.com/apply/${job.id}`, application_email: job.email || null,
    closing_at: iso(job.closes ?? (status === "closed" ? -5 : 30)), verified_at: live ? iso(job.posted) : null,
    review_notes: status === "rejected" ? "Unpaid exposure offers are not listed." : "",
    submitter_user_id: job.owner || null, submitter_email: job.owner ? "brand@example.test" : null,
    created_at: iso(job.posted - 1), updated_at: iso(job.posted), published_at: live ? iso(job.posted) : null,
    featured_paid_at: job.featured ? iso(job.posted) : null, featured_until: job.featured ? iso(14) : null, featured_amount_cents: job.featured ? 4900 : null,
    highlight_until: job.highlight ? iso(7) : null, company_website: job.website || null,
    pay_per_video_usd: type === "cash" ? job.pay ?? null : null, company_slug: slug(job.company),
  }));
  for (const tag of inferTags({ company: job.company, title: job.title, description: job.description, deliverables: job.deliverables, eligibility: job.eligibility || "", compensation_type: type, compensation_text: payText, cash_amount: job.pay ?? null }))
    sql.push(insert("board_job_tags", { job_id: job.id, tag }, "INSERT OR IGNORE"));
}
const questions = questionsSchema.parse([
  { field: "compensationType", message: "How is this paid? Listings need a stated fee, product value or commission." },
  { field: "videos", message: "How many videos, and how long should each be?" },
]);
sql.push(insert("board_job_clarifications", { id: "seed-clar-1", job_id: "seed-changes", round: 1, questions: JSON.stringify(questions), created_at: iso(-1), sent_at: iso(-1), expires_at: iso(13), created_by: "agent" }));

// ---- Applications, saved jobs, apply clicks ------------------------------------------------------------------------
const profileOf = (user: string) => JSON.stringify(creatorProfileSchema.parse(profiles.find(p => p.user === user)!.profile));
const apps = [
  { id: "seed-app-1", job: "seed-email", user: "seed-maya", status: "sent", days: -1, message: "Hi! I film skincare and fashion try-ons weekly; happy to send raw files too." },
  { id: "seed-app-2", job: "qa-2", user: "seed-maya", status: "sent", days: -2, message: "Your serum fits my routine videos perfectly." },
  { id: "seed-app-3", job: "seed-email", user: "seed-jordan", status: "sent", days: 0, message: "I can do a fast-paced try-on with clean voiceover." },
  { id: "seed-app-4", job: "qa-2", user: "seed-anastasia", status: "failed", days: 0, message: "I'd love to do a slow, travel-style unboxing." },
];
for (const app of apps) {
  const job = jobs.find(j => j.id === app.job)!, user = users.find(u => u.id === app.user)!;
  sql.push(insert("board_applications", {
    id: app.id, job_id: app.job, user_id: app.user, recipient: job.email!, reply_email: user.email, job_title: job.title, company: job.company,
    profile_json: profileOf(app.user), message: app.message, status: app.status, created_at: iso(app.days),
  }));
}
for (const job of ["qa-3", "seed-highlight", "seed-gaming"]) sql.push(insert("board_saved_jobs", { user_id: "seed-maya", job_id: job, created_at: iso(-1) }));
for (let d = -13; d <= 0; d++) for (const job of ["qa-1", "seed-email"]) sql.push(insert("board_apply_clicks", { job_id: job, day: dateKey(d), clicks: 1 + ((d + 20) * 7) % 9 }));

// ---- Two weeks of views for the brand's posting report -------------------------------------------------------------
let n = 0;
for (let d = -13; d <= 0; d++) for (const job of ["qa-1", "seed-closed"]) {
  // One session per view: a listing impression, then for some a brief open and an apply click, as a real visit goes.
  const views = 20 + ((d + 30) * 13) % 40;
  for (let i = 0; i < views; i++) {
    const session = `seed-s-${job}-${d}-${i}`, start = now.getTime() + d * DAY - i * 7 * 60_000;
    const properties = JSON.stringify(job === "qa-1" ? { jobId: job, featured: true, position: 1 + (i % 5) } : { jobId: job });
    const steps = ["job_impression", ...(i % 3 === 0 ? ["job_brief_open"] : []), ...(i % 9 === 0 ? ["apply_click"] : [])];
    steps.forEach((name, step) => {
      const at = new Date(start + step * 40_000).toISOString();
      sql.push(insert("analytics_events", { id: `seed-ev-${n++}`, session_id: session, name, path: "/jobs", source: i % 3 ? "direct" : "google", device: i % 2 ? "mobile" : "desktop", properties, origin: "browser", occurred_at: at, received_at: at }));
    });
  }
}

// ---- Apply ------------------------------------------------------------------------------------------------------------
mkdirSync(".wrangler", { recursive: true });
const file = ".wrangler/seed-local.sql";
writeFileSync(file, sql.join("\n") + "\n");
console.log(`Wrote ${sql.length} statements to ${file}; applying to the LOCAL JOB_BOARD database…`);
execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "JOB_BOARD", "--local", "--file", file], { stdio: ["ignore", "ignore", "inherit"] });
console.log(`Seeded ${users.length} accounts, ${profiles.length} creator profiles, ${jobs.length} jobs, ${apps.length} applications. Sign in with local-magic-link.sh (QA skill).`);
