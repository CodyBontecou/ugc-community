/**
 * ugc live: ugc.community's analytics, postings and applications as one live view, for a Rex tab (scripts/live/ugc.lua)
 * or a script (`--json`). Modeled on isobot's `runner queue --watch`.
 *
 * Everything here is pure so it can be tested (core.test.mjs); main.mjs reads D1 and wires it to the terminal.
 * "Today" is the local day of the machine running it; "yday" compares against yesterday up to the same clock time.
 */

export const SITE = "https://ugc.community";

// ── Reading ──────────────────────────────────────────────────────────────────

/** Local midnight today, yesterday, and a week back, as Dates. */
export function dayBounds(now) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yday = new Date(today);
  yday.setDate(yday.getDate() - 1);
  const week = new Date(today);
  week.setDate(week.getDate() - 7);
  return { today, yday, week };
}

/** The SQL main.mjs sends in one `wrangler d1 execute` call; results come back in this order. */
export function queries(now) {
  const { yday, week } = dayBounds(now);
  const since = yday.toISOString();
  const weekIso = week.toISOString();
  return [
    `SELECT received_at AS at, session_id AS s, name AS n, path AS p, source AS src, device AS d, properties AS props
       FROM analytics_events WHERE received_at >= '${since}' ORDER BY sequence`,
    `SELECT id, status, company, title, created_at, updated_at, published_at, submitter_email, review_flags, review_notes,
            featured_until, application_url, application_email, pay_per_video_usd, compensation_text, closing_at, company_website
       FROM board_jobs WHERE status IN ('pending_review','needs_changes','published') OR updated_at >= '${weekIso}'
       ORDER BY created_at DESC LIMIT 500`,
    `SELECT job_id, day, clicks FROM board_apply_clicks WHERE day >= '${weekIso.slice(0, 10)}'`,
    `SELECT id, job_id, company, job_title, status, reply_email, created_at FROM board_applications
       WHERE created_at >= '${weekIso}' ORDER BY created_at DESC LIMIT 200`,
    `SELECT id, email, created_at FROM users WHERE created_at >= ${yday.getTime()} ORDER BY created_at`,
  ];
}

const NOISE = new Set(["web_vital", "scroll_depth", "page_engagement", "job_impression"]);

function json(text, fallback) {
  try { return text ? JSON.parse(text) : fallback; } catch { return fallback; }
}

/** Turns the five result sets into what the view shows. */
export function buildSnapshot([eventRows, jobRows, clickRows, appRows, userRows], now) {
  const { today, yday } = dayBounds(now);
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
  const jobsToday = jobs.filter(j => j.created_at >= todayIso).length;
  const jobsYday = jobs.filter(j => j.created_at >= ydayIso && j.created_at < sameTimeYday).length;

  const todaySessions = sessionsOf(todays);
  const tally = (items, keyOf) => {
    const m = new Map();
    for (const i of items) m.set(keyOf(i), (m.get(keyOf(i)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([key, n]) => ({ key, n }));
  };
  const hourly = Array(24).fill(0);
  for (const s of todaySessions) hourly[new Date(s.start).getHours()]++;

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

  const review = jobs.filter(j => j.status === "pending_review" || j.status === "needs_changes")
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

// ── Brand outreach (local files from ~/dev/ugc-metrics/outreach) ─────────────

/** Minimal CSV: a header row, commas, and "quoted, fields" with "" escapes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') quoted = false; else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(f => f !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some(f => f !== "")) rows.push(row);
  const [head, ...rest] = rows;
  return head ? rest.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()]))) : [];
}

const hostOf = url => {
  try { return new URL(/^https?:/.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, ""); } catch { return ""; }
};

/**
 * Outreach as the view shows it, from the files the outreach tasks write (null when there are none):
 * contacts.csv (every brand emailed), inbox.json (replies, opt-outs and bounces the inbox check found),
 * runs/<date>.json (what each weekly run sent). `jobs` are the snapshot's board_jobs rows, to spot brands that posted.
 */
export function buildOutreach({ contactsCsv, inbox, runs = [] }, jobs, now) {
  if (!contactsCsv && !inbox && !runs.length) return null;
  const contacts = contactsCsv ? parseCsv(contactsCsv) : [];
  const count = status => contacts.filter(c => c.status === status).length;
  const posted = contacts.filter(c => {
    const domain = (c.domain || c.email.split("@")[1] || "").toLowerCase();
    const name = c.brand.toLowerCase().replace(/\s*\(.*\)\s*/, "").trim();
    return jobs.some(j => (domain && hostOf(j.company_website ?? "").endsWith(domain))
      || (name.length > 2 && String(j.company ?? "").toLowerCase().includes(name)));
  }).map(c => c.brand);
  const monthAgo = now.getTime() - 30 * 86_400_000;
  const items = (inbox?.items ?? [])
    .filter(i => Date.parse(i.at) >= monthAgo)
    .map(i => ({ ...i, id: `reach:${i.id}`, needsOwner: Boolean(i.needs_owner) }))
    .sort((a, b) => Number(b.needsOwner) - Number(a.needsOwner) || b.at.localeCompare(a.at));
  const recentRuns = runs
    .map(r => ({ ...r, id: `run:${r.date ?? r.at}`, sent: r.sent ?? [], followups: r.followups ?? [], skipped: r.skipped ?? [] }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 4);
  return {
    checkedAt: inbox?.checked_at ?? null,
    summary: {
      contacted: contacts.length,
      replied: count("replied"),
      optedOut: count("opted_out"),
      bounced: count("bounced"),
      waiting: items.filter(i => i.needsOwner).length,
      posted,
    },
    items,
    runs: recentRuns,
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
  for (const j of next.review) if (!reviewIds.has(j.id)) add(`review:${j.id}`, j.created_at, `posting to review: ${j.company} — ${j.title}`);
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

// ── Text ─────────────────────────────────────────────────────────────────────

const ESC = "\x1b[";
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/y;
export const SELECT_BG = "\x1b[48;5;236m";
const NO_BG = "\x1b[49m";

export function visibleWidth(line) {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    ANSI.lastIndex = i;
    const m = ANSI.exec(line);
    if (m) { i += m[0].length - 1; continue; }
    n++;
  }
  return n;
}

/** Cuts a line to `width` visible columns, with … when something is cut. */
export function cut(line, width) {
  if (visibleWidth(line) <= width) return line;
  let n = 0;
  let out = "";
  for (let i = 0; i < line.length; i++) {
    ANSI.lastIndex = i;
    const m = ANSI.exec(line);
    if (m) { out += m[0]; i += m[0].length - 1; continue; }
    if (n >= width - 1) return `${out}…${ESC}0m`;
    out += line[i];
    n++;
  }
  return out;
}

export function wrap(text, width, max = 4) {
  const out = [];
  let line = "";
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) { out.push(line); line = ""; }
    line = line ? `${line} ${word}` : word;
    if (out.length >= max) break;
  }
  if (line && out.length < max) out.push(line);
  return out.length ? out : [""];
}

const paint = (code, on) => text => (on && text ? `${ESC}${code}m${text}${ESC}0m` : text);

export function clock(iso, now) {
  const d = new Date(iso);
  const t = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return dayBounds(now).today <= d ? t : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${t}`;
}

export function ago(iso, now) {
  const s = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
  if (s < 90) return `${s}s`;
  if (s < 5400) return `${Math.round(s / 60)}m`;
  if (s < 172800) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

const SPARK = "▁▂▃▄▅▆▇█";
export function sparkline(values, upTo = values.length) {
  const max = Math.max(1, ...values);
  return values.map((v, i) => (i >= upTo ? " " : v ? SPARK[Math.min(7, Math.ceil((v / max) * 7))] : "·")).join("");
}

function compare(now, then) {
  return then === undefined ? "" : ` (${then} yday)`;
}

function money(job) {
  if (job.pay_per_video_usd) return `$${Math.round(job.pay_per_video_usd)}/video`;
  return job.compensation_text ? job.compensation_text.slice(0, 40) : "";
}

// ── The view ─────────────────────────────────────────────────────────────────

export const SECTIONS = ["review", "outreach", "sent", "clicks", "postings", "visitors", "signups"];

const reachLabel = kind => ({ reply: "brand reply", opt_out: "opted out", bounce: "bounced" })[kind] ?? kind;
const runText = r => `sent ${r.sent.length}, ${r.followups.length} follow-up${r.followups.length === 1 ? "" : "s"}${r.skipped.length ? `, skipped ${r.skipped.length}` : ""}`;

/** The header and every body line, each { text, key?, kind } where kind is title, row, detail, info or blank. */
export function viewLines(snap, state, { width, color = true, changes = [] }) {
  const now = new Date(snap.at);
  const bold = paint("1", color);
  const dim = paint("2", color);
  const green = paint("32", color);
  const yellow = paint("33", color);
  const cyan = paint("36", color);
  const magenta = paint("35", color);
  const t = snap.today;
  const y = snap.yday;

  const visitors = `${bold(String(t.visitors))} visitors${dim(compare(t.visitors, y.visitors))}`;
  const applies = `${green(`${t.sent} application${t.sent === 1 ? "" : "s"} sent`)}${dim(compare(0, y.sent))} · ${t.applyClicks} apply clicks${dim(compare(0, y.applyClicks))}`;
  const rest = `${t.views} views · ${t.signups} sign-ups${dim(compare(0, y.signups))} · ${t.newJobs} new jobs · ${t.subscribes} subscribed`;
  const time = dim(`· ${clock(snap.at, now)}`);
  const full = `${bold("ugc.community")}  ${visitors} · ${applies} · ${rest}  ${time}`;
  const narrow = visibleWidth(full) > width;
  const header = narrow ? `${bold("ugc.community")}  ${visitors} · ${applies}  ${time}` : full;

  const body = [];
  const push = (text, kind = "info", key) => body.push({ text, kind, key });
  const list = items => items.map(i => `${i.key} ${bold(String(i.n))}`).join(dim(" · ")) || dim("none yet");
  if (narrow) push(`  ${rest}`);
  const sources = `  ${dim("sources")}  ${list(snap.sources)}`;
  const devices = `${dim("devices")}  ${list(snap.devices)}`;
  const hours = `  ${dim("hours  ")}  ${cyan(sparkline(snap.hourly, now.getHours() + 1))}`;
  const pages = `${dim("pages")}  ${list(snap.pages)}`;
  if (narrow) {
    push(sources);
    push(`  ${dim("devices")}  ${list(snap.devices)}`);
    push(hours);
    push(`  ${dim("pages  ")}  ${list(snap.pages)}`);
  } else {
    push(`${sources}     ${devices}`);
    push(`${hours}  ${pages}`);
  }
  push("", "blank");

  const unseen = changes.filter(c => !c.seen).length;
  if (changes.length) {
    push(bold(`What changed (${changes.length}${unseen ? `, ${unseen} new` : ""})`), "title");
    for (const c of [...changes].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6)) {
      push(`  ${c.seen ? dim("·") : yellow("✦")} ${dim(clock(c.at, now))}  ${c.seen ? dim(c.text) : c.text}`);
    }
    if (changes.length > 6) push(dim(`  … ${changes.length - 6} more (c clears)`));
    push("", "blank");
  }
  const marked = changedKeys(changes.filter(c => !c.seen));
  const star = key => (marked.has(key) ? yellow("✦") : " ");
  const bar = (paintFn) => paintFn("▌");

  const section = (name, title, items, row, details, empty) => {
    push(bold(`${title} (${items.length})`), "title", `section:${name}`);
    if (!items.length) push(dim(`  ${empty}`));
    for (const item of items) {
      const key = row.key(item);
      push(`${bar(row.color)}${star(key)}${row.text(item)}`, "row", key);
      if (state.expanded.has(key)) {
        for (const d of details(item)) {
          const pieces = d === "" ? [""] : wrap(d.text ?? d, width - 8, d.max ?? 3);
          pieces.forEach((piece, i) => push(`      ${i ? "  " : ""}${d.style ? d.style(piece) : piece}`, "detail", key));
        }
        push("", "blank", key);
      }
    }
    push("", "blank");
  };

  section("review", "Needs review", snap.review, {
    key: j => `job:${j.id}`, color: yellow,
    text: j => ` ${yellow(j.status === "needs_changes" ? "changes" : "review ")} ${dim(ago(j.created_at, now).padStart(4))}  ${bold(j.company)} — ${j.title}${j.review_flags.length ? yellow(`  ⚑ ${j.review_flags.length}`) : ""}`,
  }, j => jobDetails(j, now, { dim, yellow }), "nothing waiting");

  const reach = snap.outreach;
  if (reach) {
    const s = reach.summary;
    const line = `${s.contacted} contacted · ${s.replied} replied · ${s.optedOut} opted out · ${s.bounced} bounced · `
      + `${s.posted.length ? green(`${s.posted.length} posted (${s.posted.join(", ")})`) : "0 posted"}`
      + dim(` · inbox checked ${reach.checkedAt ? `${ago(reach.checkedAt, now)} ago` : "never"}`);
    const rows = [...reach.items, ...reach.runs];
    push(bold(`Outreach${s.waiting ? yellow(` · ${s.waiting} need${s.waiting === 1 ? "s" : ""} you`) : ""}`), "title", "section:outreach");
    push(`  ${line}`);
    for (const r of rows) {
      const isRun = r.id.startsWith("run:");
      const tag = isRun ? cyan("run    ") : r.needsOwner ? yellow("reply  ") : r.kind === "reply" ? dim("replied") : r.kind === "bounce" ? yellow("bounce ") : dim("opt-out");
      const text = isRun ? `weekly run: ${runText(r)}` : `${bold(r.brand)}${r.gist ? `  ${dim(r.gist)}` : ""}`;
      push(`${bar(isRun ? cyan : r.needsOwner ? yellow : dim)}${star(r.id)} ${tag} ${dim(ago(r.at, now).padStart(4))}  ${text}`, "row", r.id);
      if (state.expanded.has(r.id)) {
        for (const d of isRun ? runDetails(r, { dim }) : reachDetails(r, now, { dim, yellow })) {
          const pieces = wrap(d.text ?? d, width - 8, d.max ?? 3);
          pieces.forEach((piece, i) => push(`      ${i ? "  " : ""}${d.style ? d.style(piece) : piece}`, "detail", r.id));
        }
        push("", "blank", r.id);
      }
    }
    if (!rows.length) push(dim("  no replies yet"));
    push("", "blank");
  }

  const recent = a => now - Date.parse(a.at) < 172_800_000;
  section("sent", "Applications sent on the site, last 48 h", snap.sent.filter(recent), {
    key: a => a.id, color: green,
    text: a => ` ${dim(clock(a.at, now).padStart(12))}  ${(a.status === "failed" ? yellow : green)(a.status.padEnd(8))} ${a.job}`,
  }, a => applicationDetails(a, snap, now, { dim, green, yellow }), "none sent yet");

  section("clicks", "Apply clicks, last 48 h (not applications)", snap.clicks.filter(recent), {
    key: a => a.id, color: dim,
    text: a => ` ${dim(clock(a.at, now).padStart(12))}  ${a.source.padEnd(8)} ${dim(a.device.padEnd(7))} ${a.destination.padEnd(8)} ${a.job}`,
  }, a => applicationDetails(a, snap, now, { dim, green, yellow }), "no apply clicks yet");

  section("postings", "Live postings", snap.postings, {
    key: p => `job:${p.id}`, color: cyan,
    text: p => ` ${p.featured ? magenta("★") : " "} ${stats(p, { dim, green })}  ${bold(p.company)} — ${p.title}`,
  }, p => postingDetails(p, now, { dim, magenta }), "no live postings");

  const shown = snap.visitors.slice(0, 40);
  section("visitors", `Visitors today${snap.visitors.length > shown.length ? `, newest ${shown.length}` : ""}`, shown, {
    key: v => `visit:${v.id}`, color: dim,
    text: v => ` ${dim(clock(v.start, now).padStart(5))}  ${v.source.padEnd(9)} ${dim(v.device.padEnd(7))} ${String(v.pages.length).padStart(2)} pg ${dim(`${String(v.engaged).padStart(4)}s`)}  ${v.did.length ? green(v.did.join(", ")) + "  " : ""}${dim(v.pages.slice(0, 4).join(" → "))}`,
  }, v => trailLines(v, now, { dim, green, yellow }), "nobody yet today");

  section("signups", "Sign-ups today", snap.signups, {
    key: u => `user:${u.id}`, color: green,
    text: u => ` ${dim(clock(u.at, now).padStart(5))}  ${u.email}`,
  }, u => [{ text: `account ${u.id}`, style: dim }], "none yet");

  return { header, body };
}

function reachDetails(r, now, { dim, yellow }) {
  const out = [
    { text: `${reachLabel(r.kind)} from ${r.email ?? "?"} · ${clock(r.at, now)}`, style: dim },
  ];
  if (r.gist) out.push({ text: r.gist, max: 4 });
  out.push(r.needsOwner
    ? { text: "waiting on you: the outreach task never answers replies", style: yellow }
    : { text: r.kind === "reply" ? "you've answered it" : "logged; never emailed again", style: dim });
  out.push({ text: "o: open the Gmail thread · ⏎ close", style: dim });
  return out;
}

function runDetails(r, { dim }) {
  const out = [];
  for (const x of r.sent) out.push(`sent → ${x.brand}${x.email ? ` <${x.email}>` : ""}${x.source ? dim(` · ${x.source}`) : ""}`);
  for (const b of r.followups) out.push({ text: `follow-up → ${typeof b === "string" ? b : b.brand}`, style: dim });
  for (const x of r.skipped) out.push({ text: `skipped ${typeof x === "string" ? x : `${x.brand}: ${x.reason}`}`, style: dim, max: 2 });
  if (!out.length) out.push({ text: "nothing sent", style: dim });
  return out;
}

function stats(p, { dim, green }) {
  const t = p.today;
  const cell = (n, label, width, paint = s => s) => padVisible(n ? paint(`${n} ${label}`) : dim(`${n} ${label}`), width);
  return `${cell(t.impressions, "seen", 8)} ${cell(t.opens, "open", 7)} ${cell(t.clicks, "apply", 8, green)} ${dim(`${String(p.clicks7d).padStart(2)} in 7d`)}`;
}

/** padEnd by visible columns, so colored text lines up. */
export function padVisible(text, width) {
  return text + " ".repeat(Math.max(0, width - visibleWidth(text)));
}

function jobDetails(j, now, { dim, yellow }) {
  const out = [
    { text: `submitted ${clock(j.created_at, now)} by ${j.submitter_email ?? "?"}`, style: dim },
    `pay: ${money(j) || "not stated"}${j.closing_at ? ` · closes ${j.closing_at.slice(0, 10)}` : ""}`,
    `applies via: ${j.application_email || j.application_url || "?"}`,
  ];
  if (j.company_website) out.push(`site: ${j.company_website}`);
  for (const f of j.review_flags) out.push({ text: `⚑ ${typeof f === "string" ? f : f.message ?? f.code ?? JSON.stringify(f)}`, style: yellow });
  if (j.review_notes) out.push({ text: `notes: ${j.review_notes}`, style: dim, max: 4 });
  out.push({ text: `o: open the review page · ⏎ close`, style: dim });
  return out;
}

function postingDetails(p, now, { dim, magenta }) {
  const out = [
    `pay: ${money(p) || "not stated"}${p.closing_at ? ` · closes ${p.closing_at.slice(0, 10)}` : ""} · published ${p.published_at ? clock(p.published_at, now) : "?"}`,
    `today: seen ${p.today.impressions} · brief opened ${p.today.opens} · apply clicks ${p.today.clicks} (server-counted ${p.goToday}) · ${p.clicks7d} in 7 days`,
    `applies via: ${p.application_email || p.application_url || "?"}`,
  ];
  if (p.featured) out.push({ text: `★ featured until ${p.featured_until.slice(0, 10)}`, style: magenta });
  if (p.review_notes) out.push({ text: `notes: ${p.review_notes}`, style: dim, max: 3 });
  out.push({ text: `o: open the listing · a: open in admin · ⏎ close`, style: dim });
  return out;
}

function applicationDetails(a, snap, now, styles) {
  const out = [a.kind === "sent"
    ? `application sent on the site (${a.status}) · ${a.job}`
    : `apply click → ${a.destination} · ${a.job}`];
  if (a.kind === "click") {
    out.push({ text: a.destination === "email"
      ? "an email apply click opens the on-site apply page (sign-in first); it was sent only if it shows up under Applications sent"
      : "an external apply click leaves for the brand's own link; whether they applied there is unknown", style: styles.dim });
  }
  if (a.replyEmail) out.push(`reply to: ${a.replyEmail}`);
  const s = a.session && snap.sessions[a.session];
  if (s) out.push(...trailLines(s, now, styles));
  out.push({ text: "o: open the listing · ⏎ close", style: styles.dim });
  return out;
}

function trailLines(v, now, { dim, green, yellow }) {
  const out = [{ text: `${v.source} · ${v.device} · ${clock(v.start, now)}–${clock(v.end, now).slice(-5)} · ${v.engaged}s engaged · ${v.events} events`, style: dim }];
  for (const step of v.trail.slice(0, 40)) {
    const style = step.strong ? green : step.warn ? yellow : step.dim ? dim : undefined;
    out.push({ text: `${step.at ? clock(step.at, now).slice(-5) : "     "}  ${step.text}`, style, max: 2 });
  }
  if (v.trail.length > 40) out.push({ text: `… ${v.trail.length - 40} more steps`, style: dim });
  return out;
}

// ── Screen, selection and keys ───────────────────────────────────────────────

export function initialState() {
  return { selected: null, expanded: new Set(), scroll: 0 };
}

/** Lays the view out for a terminal: { lines, state, hits } where hits maps screen rows to row keys. */
export function render(snap, state, { width, height, color = true, changes = [], footer = "", status }) {
  const { header, body } = viewLines(snap, state, { width, color, changes });
  const rows = [];
  for (const line of body) if (line.kind === "row" && rows.at(-1) !== line.key) rows.push(line.key);
  const selected = state.selected && rows.includes(state.selected) ? state.selected : rows[0] ?? null;
  const room = Math.max(1, height - 3);
  let scroll = state.scroll;
  const at = body.findIndex(l => l.kind === "row" && l.key === selected);
  if (at !== -1) {
    let last = at;
    while (last + 1 < body.length && body[last + 1].key === selected && body[last + 1].kind !== "row") last++;
    let top = at;
    if (top > 0 && body[top - 1].kind === "title") top--;
    if (at < scroll) scroll = top;
    if (last >= scroll + room) scroll = Math.min(at, last - room + 1);
  }
  scroll = Math.max(0, Math.min(scroll, Math.max(0, body.length - room)));
  const lines = [cut(header, width)];
  const hits = [];
  for (const line of body.slice(scroll, scroll + room)) {
    let text = cut(line.text, width);
    if (line.kind === "row" && line.key === selected) {
      text = `${SELECT_BG}${text.replaceAll(`${ESC}0m`, `${ESC}0m${SELECT_BG}`)}${" ".repeat(Math.max(0, width - visibleWidth(text)))}${NO_BG}`;
    }
    if (line.key) hits.push({ row: lines.length, key: line.key });
    lines.push(text);
  }
  while (lines.length < height - 1) lines.push("");
  const more = body.length > room ? `  ${scroll + 1}–${Math.min(body.length, scroll + room)} of ${body.length}` : "";
  lines.push(cut(paint("2", color)(`${status ?? footer}${more}`), width));
  return { lines, hits, rows, state: { ...state, selected, scroll } };
}

/** Splits terminal input into keys, clicks and wheel turns (SGR mouse reports) and focus changes. */
export function parseInput(data) {
  const out = [];
  let i = 0;
  while (i < data.length) {
    const rest = data.slice(i);
    const mouse = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(rest);
    if (mouse) {
      const button = Number(mouse[1]);
      if (mouse[4] === "M" && (button & 64)) out.push({ type: "wheel", delta: button & 1 ? 3 : -3 });
      else if (mouse[4] === "M" && (button & 3) === 0 && !(button & 32)) out.push({ type: "click", row: Number(mouse[3]) - 1 });
      i += mouse[0].length;
      continue;
    }
    const seqs = [
      ["\x1b[A", "up"], ["\x1b[B", "down"], ["\x1b[C", "right"], ["\x1b[D", "left"], ["\x1b[5~", "pageup"], ["\x1b[6~", "pagedown"],
      ["\x1b[H", "home"], ["\x1b[F", "end"], ["\x1b[I", "focus-in"], ["\x1b[O", "focus-out"], ["\x1b[Z", "prev-section"],
    ];
    const seq = seqs.find(([s]) => rest.startsWith(s));
    if (seq) {
      if (seq[1] === "focus-in" || seq[1] === "focus-out") out.push({ type: "focus", in: seq[1] === "focus-in" });
      else out.push({ type: "key", key: seq[1] });
      i += seq[0].length;
      continue;
    }
    const ch = data[i];
    const keys = {
      "\x1b": "collapse", k: "up", j: "down", g: "home", G: "end", h: "left", l: "right", "\r": "toggle", " ": "toggle",
      q: "quit", "\x03": "quit", r: "refresh", c: "clear", o: "open", a: "admin", "\t": "next-section",
      1: "section:review", 2: "section:outreach", 3: "section:sent", 4: "section:clicks", 5: "section:postings",
      6: "section:visitors", 7: "section:signups",
    };
    if (keys[ch]) out.push({ type: "key", key: keys[ch] });
    i++;
  }
  return out;
}

/** Applies one input; returns the next state and an effect for main.mjs (quit, refresh, clear, open, admin) or null. */
export function apply(state, input, layout) {
  const { rows, hits, page, sections } = layout;
  const at = Math.max(0, rows.indexOf(state.selected));
  const select = i => ({ ...state, selected: rows[Math.max(0, Math.min(rows.length - 1, i))] ?? null });
  const toggle = (key, open) => {
    const expanded = new Set(state.expanded);
    if (open ?? !expanded.has(key)) expanded.add(key); else expanded.delete(key);
    return { ...state, selected: key, expanded };
  };
  if (input.type === "wheel") return { state: { ...state, scroll: Math.max(0, state.scroll + input.delta) }, effect: null };
  if (input.type === "click") {
    const hit = hits.find(h => h.row === input.row);
    if (!hit || !rows.includes(hit.key)) return { state, effect: null };
    return { state: toggle(hit.key), effect: null };
  }
  if (input.type !== "key") return { state, effect: null };
  const k = input.key;
  if (k.startsWith("section:")) {
    const first = sections[k.slice(8)];
    return { state: first ? { ...state, selected: first } : state, effect: null };
  }
  switch (k) {
    case "up": return { state: select(at - 1), effect: null };
    case "down": return { state: select(at + 1), effect: null };
    case "pageup": return { state: select(at - page), effect: null };
    case "pagedown": return { state: select(at + page), effect: null };
    case "home": return { state: { ...select(0), scroll: 0 }, effect: null };
    case "end": return { state: select(rows.length - 1), effect: null };
    case "toggle": return { state: state.selected ? toggle(state.selected) : state, effect: null };
    case "right": return { state: state.selected ? toggle(state.selected, true) : state, effect: null };
    case "left": return { state: state.selected ? toggle(state.selected, false) : state, effect: null };
    case "collapse": return { state: { ...state, expanded: new Set() }, effect: null };
    case "next-section": case "prev-section": {
      const firsts = SECTIONS.map(s => sections[s]).filter(Boolean);
      const mine = firsts.filter(f => rows.indexOf(f) <= at).length - 1;
      const next = firsts[(mine + (k === "next-section" ? 1 : firsts.length - 1)) % firsts.length];
      return { state: next ? { ...state, selected: next } : state, effect: null };
    }
    case "quit": case "refresh": case "clear": return { state, effect: k };
    case "open": case "admin": return { state, effect: state.selected ? { [k]: state.selected } : null };
    default: return { state, effect: null };
  }
}

/** The first row key of each section, for Tab and 1–7. */
export function sectionStarts(snap, rows) {
  const firstOf = prefixes => rows.find(r => prefixes.some(p => r.startsWith(p)));
  const reviewIds = new Set(snap.review.map(j => `job:${j.id}`));
  return {
    review: rows.find(r => reviewIds.has(r)),
    outreach: firstOf(["reach:", "run:"]),
    sent: firstOf(["app:"]),
    clicks: firstOf(["click:"]),
    postings: rows.find(r => r.startsWith("job:") && !reviewIds.has(r)),
    visitors: firstOf(["visit:"]),
    signups: firstOf(["user:"]),
  };
}

/** Where o (open) and a (admin) go for a row. */
export function urlFor(snap, key, admin = false) {
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  if (kind === "job") {
    const isReview = snap.review.some(j => j.id === id);
    return admin || isReview ? `${SITE}/dashboard/admin/jobs/${id}` : `${SITE}/jobs/${id}`;
  }
  if (kind === "click" || kind === "app") {
    const a = [...snap.sent, ...snap.clicks].find(x => x.id === key);
    return a?.jobId ? `${SITE}/${admin ? "dashboard/admin/jobs" : "jobs"}/${a.jobId}` : null;
  }
  if (kind === "user") return `${SITE}/dashboard/admin/users`;
  if (kind === "reach") return snap.outreach?.items.find(i => i.id === key)?.url ?? null;
  return null;
}

/** What the tab tells Rex (OSC 7501): postings waiting for review, the newest unseen change, or today's totals. */
export function tabStatus(snap, changes) {
  const enc = msg => Buffer.from(msg, "utf8").toString("base64");
  const unseen = changes.filter(c => !c.seen).sort((a, b) => b.at.localeCompare(a.at));
  const replies = snap.outreach?.summary.waiting ?? 0;
  const waiting = [
    snap.review.length && `${snap.review.length} posting${snap.review.length === 1 ? "" : "s"} to review`,
    replies && `${replies} brand repl${replies === 1 ? "y" : "ies"}`,
  ].filter(Boolean);
  if (waiting.length) return `\x1b]7501;state=blocked:kind=permission:app=ugc:msg=${enc(waiting.join(" · "))}\x1b\\`;
  if (unseen.length) {
    return `\x1b]7501;state=idle:app=ugc:msg=${enc(`✦ ${unseen[0].text}${unseen.length > 1 ? ` (+${unseen.length - 1} more)` : ""}`)}\x1b\\`;
  }
  const t = snap.today;
  return `\x1b]7501;state=idle:app=ugc:msg=${enc(`${t.visitors} visitors · ${t.applyClicks} apply clicks today`)}\x1b\\`;
}
