/**
 * The live snapshot of ugc.community: today's analytics, postings to review, apply clicks and sent applications, live
 * postings, visitors and sign-ups. Shared by the Rex view (scripts/live) and the admin Live tab
 * (app/(dashboard)/dashboard/admin/live), so both count the same way.
 *
 * Pure: give it the rows of `queries()` in order. "Today" is the local day in `timeZone` (the admin page uses
 * America/Puerto_Rico like the other reports); without one it is the local day of the machine running it.
 * "yday" compares against yesterday up to the same clock time.
 */

import { editChanges } from "../job-board/edit-changes.mjs";
import { HELD_APPROVAL } from "../job-board/held-sql.mjs";

// ── Reading ──────────────────────────────────────────────────────────────────

/** Parts of `date` as the wall clock in `timeZone` shows them (local parts without one). */
function wall(date, timeZone) {
  if (!timeZone) return { y: date.getFullYear(), m: date.getMonth(), d: date.getDate(), h: date.getHours() };
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", hourCycle: "h23",
  }).formatToParts(date).map(p => [p.type, Number(p.value)]));
  return { y: parts.year, m: parts.month - 1, d: parts.day, h: parts.hour % 24 };
}

/** The hour (0–23) of an ISO time on the wall clock of `timeZone` (local without one). */
export const hourOf = (iso, timeZone) => wall(new Date(iso), timeZone).h;

/** Midnight today, yesterday, and a week back in `timeZone` (local without one), as Dates. */
export function dayBounds(now, timeZone) {
  const at = days => {
    if (!timeZone) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - days);
      return d;
    }
    const { y, m, d } = wall(now, timeZone);
    // Midnight as UTC, then shifted by the zone's offset at that moment (fixed for Puerto Rico; right around DST too).
    const guess = new Date(Date.UTC(y, m, d - days));
    const shown = wall(guess, timeZone);
    const offset = Date.UTC(shown.y, shown.m, shown.d, shown.h) - guess.getTime();
    return new Date(guess.getTime() - offset);
  };
  return { today: at(0), yday: at(1), week: at(7) };
}

/** The SQL to read, in this order (main.mjs: one `wrangler d1 execute` call; the admin page: one D1 batch). */
export function queries(now, timeZone) {
  const { yday, week } = dayBounds(now, timeZone);
  const since = yday.toISOString();
  const weekIso = week.toISOString();
  return [
    `SELECT received_at AS at, session_id AS s, name AS n, path AS p, source AS src, device AS d, properties AS props
       FROM analytics_events WHERE received_at >= '${since}' ORDER BY sequence`,
    `SELECT id, edit_of, status, company, title, created_at, updated_at, published_at, submitter_email, review_flags, review_notes,
            featured_until, application_url, application_email, pay_per_video_usd, compensation_text, closing_at, company_website
       FROM board_jobs WHERE status IN ('pending_review','needs_changes','published') OR updated_at >= '${weekIso}'
       ORDER BY created_at DESC LIMIT 500`,
    `SELECT job_id, day, clicks FROM board_apply_clicks WHERE day >= '${weekIso.slice(0, 10)}'`,
    `SELECT id, job_id, company, job_title, status, reply_email, created_at FROM board_applications
       WHERE created_at >= '${weekIso}' ORDER BY created_at DESC LIMIT 200`,
    `SELECT id, email, created_at FROM users WHERE created_at >= ${yday.getTime()} ORDER BY created_at`,
    // The full text of listings waiting for review, so they can be read (and approved) in the live view.
    `SELECT id, description, deliverables, eligibility, usage_rights, compensation_type, cash_amount, campaign_key, company_logo, example_videos,
            (featured_paid_at IS NOT NULL AND featured_refunded_at IS NULL) AS featured_paid, ${HELD_APPROVAL} AS held
       FROM board_jobs WHERE status IN ('pending_review','needs_changes')
         OR id IN (SELECT edit_of FROM board_jobs WHERE edit_of IS NOT NULL AND status IN ('pending_review','needs_changes')) LIMIT 100`,
  ];
}

const NOISE = new Set(["web_vital", "scroll_depth", "page_engagement", "job_impression"]);

function json(text, fallback) {
  try { return text ? JSON.parse(text) : fallback; } catch { return fallback; }
}

/** Turns the result sets into what the view shows. */
export function buildSnapshot([eventRows, jobRows, clickRows, appRows, userRows, detailRows = []], now, timeZone) {
  const { today, yday } = dayBounds(now, timeZone);
  const todayIso = today.toISOString();
  const ydayIso = yday.toISOString();
  const sameTimeYday = new Date(now.getTime() - 86_400_000).toISOString();
  const events = eventRows.map(r => ({ at: r.at, session: r.s, name: r.n, path: r.p, source: r.src, device: r.d, props: json(r.props, {}) }));
  const todays = events.filter(e => e.at >= todayIso);
  const ydays = events.filter(e => e.at >= ydayIso && e.at < sameTimeYday);

  const jobs = jobRows.map(j => ({ ...j, review_flags: json(j.review_flags, []) }));
  const jobById = new Map(jobs.map(j => [j.id, j]));
  const jobName = id => {
    const j = jobById.get(id);
    return j ? `${j.company} — ${j.title}` : `job ${String(id ?? "?").slice(0, 8)}`;
  };

  const sessionsOf = list => {
    const map = new Map();
    for (const e of list) {
      let s = map.get(e.session);
      if (!s) map.set(e.session, s = { id: e.session, source: null, device: e.device, start: e.at, end: e.at, events: [] });
      if (!s.source || (s.source === "internal" && e.source !== "internal")) s.source = e.source;
      s.end = e.at;
      s.events.push(e);
    }
    return [...map.values()];
  };
  const metrics = (list, users, newJobs, sent) => {
    const count = name => list.filter(e => e.name === name).length;
    return {
      visitors: new Set(list.map(e => e.session)).size,
      views: count("page_view"),
      applyClicks: count("apply_click"),
      sent,
      subscribes: count("email_subscribed"),
      jobsSubmitted: count("job_submitted"),
      profiles: count("profile_saved"),
      signups: users,
      newJobs,
    };
  };
  const signupsToday = userRows.filter(u => Number(u.created_at) >= today.getTime());
  const signupsYday = userRows.filter(u => Number(u.created_at) < today.getTime() && Number(u.created_at) < now.getTime() - 86_400_000);
  const jobsToday = jobs.filter(j => !j.edit_of && j.created_at >= todayIso).length;
  const jobsYday = jobs.filter(j => !j.edit_of && j.created_at >= ydayIso && j.created_at < sameTimeYday).length;

  const todaySessions = sessionsOf(todays);
  const tally = (items, keyOf) => {
    const m = new Map();
    for (const i of items) m.set(keyOf(i), (m.get(keyOf(i)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([key, n]) => ({ key, n }));
  };
  const hourly = Array(24).fill(0);
  for (const s of todaySessions) hourly[hourOf(s.start, timeZone)]++;

  // Sessions, newest first, with what they did.
  const visitors = todaySessions.map(s => describeSession(s, jobName)).sort((a, b) => b.start.localeCompare(a.start));
  const sessionById = new Map(sessionsOf(events).map(s => [s.id, s]));

  // A click on Apply is not an application: an email apply click only opens /jobs/:id/apply (sign-in first), and an
  // external one leaves the site. Applications actually sent through the site are the board_applications rows.
  const clicks = events.filter(e => e.name === "apply_click").map(e => ({
    id: `click:${e.session}:${e.at}`, kind: "click", at: e.at, jobId: e.props.jobId ?? null, job: jobName(e.props.jobId),
    destination: e.props.destination ?? "?", source: sessionById.get(e.session)?.source ?? e.source, device: e.device, session: e.session,
  })).sort((a, b) => b.at.localeCompare(a.at));
  const sent = appRows.map(a => ({
    id: `app:${a.id}`, kind: "sent", at: a.created_at, jobId: a.job_id, job: `${a.company} — ${a.job_title}`,
    status: a.status, replyEmail: a.reply_email,
  })).sort((a, b) => b.at.localeCompare(a.at));

  const clicks7d = new Map();
  const goToday = new Map();
  for (const c of clickRows) {
    clicks7d.set(c.job_id, (clicks7d.get(c.job_id) ?? 0) + Number(c.clicks));
    if (c.day === now.toISOString().slice(0, 10)) goToday.set(c.job_id, Number(c.clicks));
  }
  const perJob = (name, id) => todays.filter(e => e.name === name && e.props.jobId === id).length;
  const nowIso = now.toISOString();
  const postings = jobs.filter(j => j.status === "published").map(j => ({
    ...j,
    featured: Boolean(j.featured_until && j.featured_until > nowIso),
    today: { impressions: perJob("job_impression", j.id), opens: perJob("job_brief_open", j.id), clicks: perJob("apply_click", j.id) },
    clicks7d: clicks7d.get(j.id) ?? 0,
    goToday: goToday.get(j.id) ?? 0,
  })).sort((a, b) => b.today.clicks - a.today.clicks || b.today.opens - a.today.opens
    || b.today.impressions - a.today.impressions || String(b.published_at).localeCompare(String(a.published_at)));

  const details = new Map(detailRows.map(({ id, featured_paid, held, ...rest }) => [id, { ...rest, featured_paid: Boolean(Number(featured_paid)) }]));
  // Approved and only waiting for the brand to confirm its address: nothing left to review, so it isn't shown.
  const held = new Set(detailRows.filter(d => Number(d.held)).map(d => d.id));
  const review = jobs.filter(j => (j.status === "pending_review" || j.status === "needs_changes") && !held.has(j.id))
    .map(j => {
      // A brand's changes to a live listing (lib/job-board/listing-edits.ts): show what differs from it.
      const live = j.edit_of ? jobById.get(j.edit_of) : null;
      const changes = live ? editChanges({ ...live, ...details.get(live.id) }, { ...j, ...details.get(j.id) }) : null;
      return { ...j, details: details.get(j.id) ?? null, changes };
    })
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  return {
    at: nowIso,
    today: metrics(todays, signupsToday.length, jobsToday, sent.filter(a => a.at >= todayIso).length),
    yday: metrics(ydays, signupsYday.length, jobsYday, sent.filter(a => a.at >= ydayIso && a.at < sameTimeYday).length),
    sources: tally(todaySessions, s => s.source),
    devices: tally(todaySessions, s => s.device),
    pages: tally(todays.filter(e => e.name === "page_view"), e => e.path).slice(0, 6),
    hourly,
    review,
    clicks,
    sent,
    postings,
    visitors,
    signups: signupsToday.map(u => ({ id: u.id, email: u.email, at: new Date(Number(u.created_at)).toISOString() })).reverse(),
    sessions: Object.fromEntries([...sessionById.values()].map(s => [s.id, describeSession(s, jobName)])),
  };
}


/** A session as the view lists it: where from, how long, what it did, and its trail of events. */
export function describeSession(s, jobName) {
  const engaged = s.events.filter(e => e.name === "page_engagement").reduce((t, e) => t + (Number(e.props.seconds) || 0), 0);
  const pages = s.events.filter(e => e.name === "page_view").map(e => e.path);
  const did = [];
  const has = n => s.events.some(e => e.name === n);
  if (has("apply_click")) did.push("applied");
  if (has("job_submitted")) did.push("posted a job");
  if (has("email_subscribed")) did.push("subscribed");
  if (has("profile_saved")) did.push("saved profile");
  if (s.events.some(e => e.name === "form_submit" && e.props.form === "sign-in")) did.push("signed in");
  const trail = [];
  let seen = 0;
  const flush = () => { if (seen) trail.push({ at: null, text: `saw ${seen} listing${seen === 1 ? "" : "s"}`, dim: true }); seen = 0; };
  for (const e of s.events) {
    if (e.name === "job_impression") { seen++; continue; }
    if (NOISE.has(e.name)) continue;
    flush();
    trail.push({ at: e.at, ...trailText(e, jobName) });
  }
  flush();
  return {
    id: s.id, source: s.source, device: s.device, start: s.start, end: s.end, events: s.events.length,
    pages, engaged, did, trail,
  };
}

function trailText(e, jobName) {
  const p = e.props;
  switch (e.name) {
    case "page_view": return { text: `→ ${e.path}` };
    case "job_brief_open": return { text: `opened brief: ${jobName(p.jobId)}` };
    case "apply_click": return { text: `apply click (${p.destination ?? "?"}): ${jobName(p.jobId)}`, strong: true };
    case "navigation_click": return { text: `clicked ${p.destination ?? "a link"}`, dim: true };
    case "form_start": return { text: `started ${p.form ?? ""} form`, dim: true };
    case "form_submit": return { text: `submitted ${p.form ?? ""} form` };
    case "form_error": return { text: `form error ${p.form ?? ""}${p.fields ? ` (${p.fields.join(", ")})` : ""}`, warn: true };
    case "job_submitted": return { text: "posted a job", strong: true };
    case "email_subscribed": return { text: `subscribed to email (${p.placement ?? "?"})`, strong: true };
    case "profile_saved": return { text: "saved creator profile", strong: true };
    case "profile_draft": return { text: "drafted creator profile", dim: true };
    default: return { text: `${e.name} ${e.path}`, dim: true };
  }
}

// ── What changed between reads ───────────────────────────────────────────────

/** New things since the last read, as { key, at, text, seen }; keeps earlier ones. */
export function trackChanges(prev, next, changes) {
  if (!prev) return changes;
  const out = [...changes];
  const add = (key, at, text) => { if (!out.some(c => c.key === key)) out.push({ key, at, text, seen: false }); };
  const had = list => new Set(list.map(i => i.id));
  const reviewIds = had(prev.review);
  for (const j of next.review) if (!reviewIds.has(j.id)) add(`review:${j.id}`, j.created_at, `${j.edit_of ? "changes" : "posting"} to review: ${j.company} — ${j.title}`);
  const clickIds = had(prev.clicks);
  for (const a of next.clicks) if (!clickIds.has(a.id)) add(a.id, a.at, `apply click (${a.destination}) · ${a.job} · ${a.source}, ${a.device}`);
  const sentIds = had(prev.sent);
  for (const a of next.sent) if (!sentIds.has(a.id)) add(a.id, a.at, `application sent · ${a.job}`);
  const postIds = had(prev.postings);
  for (const p of next.postings) if (!postIds.has(p.id)) add(`post:${p.id}`, p.published_at ?? next.at, `published: ${p.company} — ${p.title}`);
  const userIds = had(prev.signups);
  for (const u of next.signups) if (!userIds.has(u.id)) add(`user:${u.id}`, u.at, `sign-up: ${u.email}`);
  const visitorIds = had(prev.visitors);
  for (const v of next.visitors) if (!visitorIds.has(v.id)) add(`visit:${v.id}`, v.start, `new visitor · ${v.source} · ${v.device} · ${v.pages[0] ?? ""}`);
  if (prev.outreach && next.outreach) {
    const reachIds = had(prev.outreach.items);
    for (const i of next.outreach.items) if (!reachIds.has(i.id)) add(i.id, i.at, `${reachLabel(i.kind)}: ${i.brand}${i.gist ? ` — ${i.gist}` : ""}`);
    const runIds = had(prev.outreach.runs);
    for (const r of next.outreach.runs) if (!runIds.has(r.id)) add(r.id, r.at, `outreach run: ${runText(r)}`);
  }
  return out;
}

export const markSeen = changes => changes.map(c => ({ ...c, seen: true }));
export const dropSeen = changes => changes.filter(c => !c.seen);
/** The row keys a change marks with ✦. */
export function changedKeys(changes) {
  const keys = new Set();
  for (const c of changes) {
    keys.add(c.key);
    const [kind, id] = [c.key.slice(0, c.key.indexOf(":")), c.key.slice(c.key.indexOf(":") + 1)];
    if (kind === "review" || kind === "post") keys.add(`job:${id}`);
    if (kind === "visit") keys.add(`visit:${id}`);
  }
  return keys;
}

export const reachLabel = kind => ({ reply: "brand reply", opt_out: "opted out", bounce: "bounced" })[kind] ?? kind;
export const runText = r => `sent ${r.sent.length}, ${r.followups.length} follow-up${r.followups.length === 1 ? "" : "s"}${r.skipped.length ? `, skipped ${r.skipped.length}` : ""}`;
