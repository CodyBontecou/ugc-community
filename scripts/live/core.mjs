/**
 * ugc live: ugc.community's analytics, postings and applications as one live view, for a Rex tab (scripts/live/ugc.lua)
 * or a script (`--json`). Modeled on isobot's `runner queue --watch`.
 *
 * The snapshot itself (queries, counting, change tracking) lives in lib/analytics/live-snapshot.mjs, shared with the
 * admin page's Live tab. Everything here is pure so it can be tested (core.test.mjs); main.mjs reads D1 and wires it
 * to the terminal.
 */

import {
  buildSnapshot, changedKeys, dayBounds, describeSession, dropSeen, markSeen, queries, reachLabel, runText, trackChanges,
} from "../../lib/analytics/live-snapshot.mjs";

export { buildSnapshot, changedKeys, dayBounds, describeSession, dropSeen, markSeen, queries, trackChanges };

/** Replaces control characters and bidi overrides in untrusted text with a space, so it can't drive the terminal. */
export const cleanText = text => text.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ");

/** A copy of the snapshot with every string (keys included) cleaned; call before any styling is added. */
export function sanitizeDeep(value) {
  if (typeof value === "string") return cleanText(value);
  if (Array.isArray(value)) return value.map(sanitizeDeep);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [cleanText(k), sanitizeDeep(v)]));
  return value;
}

export const SITE = "https://ugc.community";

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
 * `cleared` (cleared.json, written by this view) holds the rows the owner cleared; the totals still count them.
 */
export function buildOutreach({ contactsCsv, inbox, runs = [], cleared }, jobs, now) {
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
    .filter(i => !isCleared(cleared, i))
    .sort((a, b) => Number(b.needsOwner) - Number(a.needsOwner) || b.at.localeCompare(a.at));
  const recentRuns = runs
    .map(r => ({ ...r, id: `run:${r.date ?? r.at}`, sent: r.sent ?? [], followups: r.followups ?? [], skipped: r.skipped ?? [] }))
    .filter(r => !isCleared(cleared, r))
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

/** A cleared row stays hidden until something newer happens in it (the brand writes again). */
function isCleared(cleared, row) {
  const at = cleared?.[row.id];
  return at !== undefined && !(Date.parse(row.at) > Date.parse(at));
}

/** cleared.json with `rows` added: row id → the time of the message or run that was cleared. Forgets entries over 60 days old. */
export function clearRows(cleared, rows, now) {
  const next = { ...cleared, ...Object.fromEntries(rows.map(r => [r.id, r.at])) };
  return Object.fromEntries(Object.entries(next).filter(([, at]) => !(Date.parse(at) < now.getTime() - 60 * 86_400_000)));
}

/** cleared.json with `ids` taken back out. */
export function restoreRows(cleared, ids) {
  return Object.fromEntries(Object.entries(cleared ?? {}).filter(([id]) => !ids.includes(id)));
}

export const isOutreachRow = key => /^(reach|run):/.test(key ?? "");

/** Where the selection goes when `ids` are cleared: the next outreach row, else the one before, else the section's title. */
export function selectAfterClear(rows, selected, ids) {
  if (!ids.includes(selected)) return selected;
  const at = rows.indexOf(selected);
  const left = key => isOutreachRow(key) && !ids.includes(key);
  return rows.slice(at + 1).find(left) ?? rows.slice(0, Math.max(0, at)).findLast(left) ?? "section:outreach";
}

// ── Text ─────────────────────────────────────────────────────────────────────

const ESC = "\x1b[";
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/y;
export const SELECT_BG = "\x1b[48;5;236m";
const NO_BG = "\x1b[49m";

/** Columns one UTF-16 unit takes: 2 for wide (CJK) characters. An emoji is two units of 1, which is the 2 it shows as. */
const columns = ch => (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1);

export function visibleWidth(line) {
  let n = 0;
  for (let i = 0; i < line.length; i++) {
    ANSI.lastIndex = i;
    const m = ANSI.exec(line);
    if (m) { i += m[0].length - 1; continue; }
    n += columns(line[i]);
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
    const w = columns(line[i]);
    if (n + w > width - 1) return `${out}…${ESC}0m`;
    out += line[i];
    n += w;
  }
  return out;
}

/**
 * The bytes that draw a full screen of lines. Each line is cleared before it is written, never after: after a line that
 * fills the width the cursor still sits on the last column, so clearing from there erases its last character.
 */
export function frame(lines) {
  return `${ESC}H${lines.map(l => `${ESC}K${l}`).join("\r\n")}`;
}

/** Wraps text into at most `max` lines. A word wider than a line (a long URL) is split, so nothing runs off the edge. */
export function wrap(text, width, max = 4) {
  const room = Math.max(2, width);
  const out = [];
  let line = "";
  const words = String(text).split(/\s+/).filter(Boolean).flatMap(word => splitWord(word, room));
  for (const word of words) {
    if (line && visibleWidth(line) + 1 + visibleWidth(word) > room) {
      out.push(line);
      line = "";
      if (out.length >= max) break;
    }
    line = line ? `${line} ${word}` : word;
  }
  if (line && out.length < max) out.push(line);
  return out.length ? out : [""];
}

function splitWord(word, width) {
  if (visibleWidth(word) <= width) return [word];
  const parts = [""];
  for (const piece of word.match(/\x1b\[[0-9;?]*[A-Za-z]|[\s\S]/gu)) {
    if (visibleWidth(parts.at(-1)) + visibleWidth(piece) > width) parts.push("");
    parts[parts.length - 1] += piece;
  }
  return parts;
}

/** The part of from/to that differs, with a little shared context on each side. */
export function changedSpan(from, to, context = 30) {
  let p = 0;
  while (p < from.length && p < to.length && from[p] === to[p]) p++;
  let s = 0;
  while (s < from.length - p && s < to.length - p && from[from.length - 1 - s] === to[to.length - 1 - s]) s++;
  const start = Math.max(0, p - context);
  const endFrom = Math.min(from.length, from.length - s + context);
  const endTo = Math.min(to.length, to.length - s + context);
  const lead = start > 0 ? "…" : "";
  return {
    from: from ? `${lead}${from.slice(start, endFrom)}${endFrom < from.length ? "…" : ""}` : "",
    to: to ? `${lead}${to.slice(start, endTo)}${endTo < to.length ? "…" : ""}` : "",
  };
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

/** Sections that start open. The long lists (clicks, postings, visitors, sign-ups) start closed: tap a title to open it. */
export const OPEN_SECTIONS = new Set(["review", "outreach", "sent"]);

/** Below this many columns (a phone), rows drop secondary columns and lines wrap instead of being cut. */
export const NARROW = 72;

export function sectionOpen(state, name) {
  return state.sections?.[name] ?? OPEN_SECTIONS.has(name);
}

/** Packs chunks into lines no wider than `width`, joined by `sep`; continuation lines start with `indent`. */
export function pack(chunks, width, { first = "", indent = "    ", sep = " · " } = {}) {
  const lines = [];
  let line = first;
  let fresh = true;
  for (const chunk of chunks) {
    const next = fresh ? `${line}${chunk}` : `${line}${sep}${chunk}`;
    if (!fresh && visibleWidth(next) > width) { lines.push(line); line = `${indent}${chunk}`; } else line = next;
    fresh = false;
  }
  lines.push(line);
  return lines;
}

/** The header and every body line, each { text, key?, kind } where kind is row, detail, info or blank. */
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
  const narrow = width < NARROW;
  const pad = narrow ? "   " : "      ";

  const visitors = `${bold(String(t.visitors))} visitors${dim(compare(t.visitors, y.visitors))}`;
  const sent = `${green(`${t.sent} application${t.sent === 1 ? "" : "s"} sent`)}${dim(compare(0, y.sent))}`;
  const clicks = `${t.applyClicks} apply clicks${dim(compare(0, y.applyClicks))}`;
  const applies = `${sent} · ${clicks}`;
  const restParts = [`${t.views} views`, `${t.signups} sign-ups${dim(compare(0, y.signups))}`, `${t.newJobs} new jobs`, `${t.subscribes} subscribed`];
  const rest = restParts.join(" · ");
  const time = dim(`· ${clock(snap.at, now)}`);
  const full = `${bold("ugc.community")}  ${visitors} · ${applies} · ${rest}  ${time}`;
  const tight = visibleWidth(full) > width;
  const mid = `${bold("ugc.community")}  ${visitors} · ${applies}  ${time}`;
  const header = !tight ? full : narrow || visibleWidth(mid) > width ? `${bold("ugc.community")}  ${dim(clock(snap.at, now))}` : mid;

  const body = [];
  const push = (text, kind = "info", key) => body.push({ text, kind, key });
  const chunks = items => (items.length ? items.map(i => `${i.key} ${bold(String(i.n))}`) : [dim("none yet")]);
  const list = items => chunks(items).join(dim(" · "));
  const hours = `  ${dim("hours  ")}  ${cyan(sparkline(snap.hourly, now.getHours() + 1))}`;
  if (narrow || tight) {
    // Nothing is cut: the totals and each list wrap onto as many lines as the width needs.
    const totals = header === mid ? restParts : [visitors, sent, clicks, ...restParts];
    for (const l of pack(totals, width, { first: "  ", indent: "  " })) push(l);
    for (const [label, items] of [["sources", snap.sources], ["devices", snap.devices]]) {
      for (const l of pack(chunks(items), width, { first: `  ${dim(label.padEnd(7))}  `, indent: "           ", sep: dim(" · ") })) push(l);
    }
    push(hours);
    for (const l of pack(chunks(snap.pages), width, { first: `  ${dim("pages  ")}  `, indent: "           ", sep: dim(" · ") })) push(l);
  } else {
    push(`  ${dim("sources")}  ${list(snap.sources)}     ${dim("devices")}  ${list(snap.devices)}`);
    push(`${hours}  ${dim("pages")}  ${list(snap.pages)}`);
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
  // A row of tap targets: each button records its visible columns, so a click (a tap in Rex) on it runs its action.
  // Buttons that don't fit the width go on the next line, so none is cut off on a phone.
  const pushButtons = (buttons, key) => {
    let text = pad;
    let spans = [];
    for (const b of buttons) {
      const label = ` ${b.label} `;
      if (spans.length && visibleWidth(text) + label.length > width) {
        body.push({ text, kind: "detail", key, buttons: spans });
        text = pad;
        spans = [];
      }
      spans.push({ from: visibleWidth(text), to: visibleWidth(text) + label.length, action: b.action });
      text += `${color ? `${ESC}${b.color}m${label}${ESC}0m` : `[${b.label}]`}  `;
    }
    body.push({ text, kind: "detail", key, buttons: spans });
  };
  const pushDetails = (list, key) => {
    for (const d of list) {
      if (d.buttons) { pushButtons(d.buttons, key); continue; }
      const pieces = d === "" ? [""] : wrap(d.text ?? d, width - pad.length - 2, d.max ?? 3);
      pieces.forEach((piece, i) => push(`${pad}${i ? "  " : ""}${d.style ? d.style(piece) : piece}`, "detail", key));
    }
    push("", "blank", key);
  };
  const marked = changedKeys(changes.filter(c => !c.seen));
  const star = key => (marked.has(key) ? yellow("✦") : " ");
  const bar = (paintFn) => paintFn("▌");
  // A section's title is a row too: tap it (or ⏎) to open or close the section.
  const title = (name, text, count, extra = "") => {
    const open = sectionOpen(state, name);
    push(`${dim(open ? "▾" : "▸")} ${bold(text)} ${dim(`(${count})`)}${extra}`, "row", `section:${name}`);
    return open;
  };

  const section = (name, label, items, row, details, empty, count = items.length) => {
    // Closed sections stack without a blank line between them, so on a phone they fit on one screen.
    if (!title(name, label, count)) return;
    if (!items.length) push(dim(`  ${empty}`));
    for (const item of items) {
      const key = row.key(item);
      const text = `${bar(row.color)}${star(key)}${row.text(item)}`;
      push(text, "row", key);
      // A row cut to fit a phone shows its whole name first when opened.
      const whole = row.name && visibleWidth(text) > width ? [{ text: row.name(item), max: Infinity }] : [];
      if (state.expanded.has(key)) pushDetails([...whole, ...details(item)], key);
    }
    push("", "blank");
  };
  const age = iso => dim(ago(iso, now).padStart(4));

  section("review", "Needs review", snap.review, {
    key: j => `job:${j.id}`, color: yellow, name: j => `${j.company} — ${j.title}`,
    text: j => {
      const tag = j.status === "needs_changes" ? yellow("changes ") : j.edit_of ? yellow("edit    ") : narrow ? "" : yellow("review  ");
      return ` ${tag}${age(j.created_at)}  ${bold(j.company)} — ${j.title}${j.review_flags.length ? yellow(`  ⚑ ${j.review_flags.length}`) : ""}`;
    },
  }, j => jobDetails(j, now, { dim, yellow, green }, state.busy?.[`job:${j.id}`]), "nothing waiting");

  const reach = snap.outreach;
  if (reach) {
    const s = reach.summary;
    const rows = [...reach.items, ...reach.runs];
    if (title("outreach", "Outreach", rows.length, s.waiting ? yellow(` · ${s.waiting} need${s.waiting === 1 ? "s" : ""} you`) : "")) {
      const parts = [`${s.contacted} contacted`, `${s.replied} replied`, `${s.optedOut} opted out`, `${s.bounced} bounced`,
        s.posted.length ? green(`${s.posted.length} posted (${s.posted.join(", ")})`) : "0 posted",
        dim(`inbox checked ${reach.checkedAt ? `${ago(reach.checkedAt, now)} ago` : "never"}`)];
      for (const l of pack(parts, width, { first: "  ", indent: "  " })) push(l);
      const buttons = [
        ...(rows.length ? [{ label: "✓ Clear all", action: "dismiss-all", color: "7" }] : []),
        ...(state.undo?.length ? [{ label: `↩ Undo clear (${state.undo.length})`, action: "undo", color: "7" }] : []),
      ];
      if (buttons.length) pushButtons(buttons, "section:outreach");
      for (const r of rows) {
        const isRun = r.id.startsWith("run:");
        const tag = isRun ? cyan("run    ") : r.needsOwner ? yellow("reply  ") : r.kind === "reply" ? dim("replied") : r.kind === "bounce" ? yellow("bounce ") : dim("opt-out");
        const text = isRun ? `weekly run: ${runText(r)}` : `${bold(r.brand)}${r.gist ? `  ${dim(r.gist)}` : ""}`;
        push(`${bar(isRun ? cyan : r.needsOwner ? yellow : dim)}${star(r.id)} ${tag} ${age(r.at)}  ${text}`, "row", r.id);
        if (state.expanded.has(r.id)) pushDetails(isRun ? runDetails(r, { dim }) : reachDetails(r, now, { dim, yellow }), r.id);
      }
      if (!rows.length) push(dim("  nothing new"));
      push("", "blank");
    }
  }

  const recent = a => now - Date.parse(a.at) < 172_800_000;
  section("sent", narrow ? "Applications sent, 48 h" : "Applications sent on the site, last 48 h", snap.sent.filter(recent), {
    key: a => a.id, color: green, name: a => a.job,
    text: a => (narrow
      ? ` ${age(a.at)}  ${a.status === "failed" ? yellow("failed ") : ""}${a.job}`
      : ` ${dim(clock(a.at, now).padStart(12))}  ${(a.status === "failed" ? yellow : green)(a.status.padEnd(8))} ${a.job}`),
  }, a => applicationDetails(a, snap, now, { dim, green, yellow }), "none sent yet");

  section("clicks", narrow ? "Apply clicks, 48 h" : "Apply clicks, last 48 h (not applications)", snap.clicks.filter(recent), {
    key: a => a.id, color: dim, name: a => a.job,
    text: a => (narrow
      ? ` ${age(a.at)}  ${a.source.slice(0, 8).padEnd(8)} ${dim(a.destination === "email" ? "@" : "↗")} ${a.job}`
      : ` ${dim(clock(a.at, now).padStart(12))}  ${a.source.padEnd(8)} ${dim(a.device.padEnd(7))} ${a.destination.padEnd(8)} ${a.job}`),
  }, a => applicationDetails(a, snap, now, { dim, green, yellow }), "no apply clicks yet");

  section("postings", "Live postings", snap.postings, {
    key: p => `job:${p.id}`, color: cyan, name: p => `${p.company} — ${p.title}`,
    text: p => (narrow
      ? ` ${p.featured ? magenta("★") : " "} ${bold(p.company)} — ${p.title}${dim(` · ${p.today.impressions} seen · ${p.today.clicks} apply`)}`
      : ` ${p.featured ? magenta("★") : " "} ${stats(p, { dim, green })}  ${bold(p.company)} — ${p.title}`),
  }, p => postingDetails(p, now, { dim, magenta }), "no live postings");

  const shown = snap.visitors.slice(0, 40);
  section("visitors", "Visitors today", shown, {
    key: v => `visit:${v.id}`, color: dim,
    text: v => (narrow
      ? ` ${dim(clock(v.start, now).padStart(5))}  ${v.source.slice(0, 8).padEnd(8)} ${String(v.pages.length).padStart(2)} pg ${dim(`${String(v.engaged).padStart(4)}s`)}  ${v.did.length ? green(v.did.join(", ")) : ""}`
      : ` ${dim(clock(v.start, now).padStart(5))}  ${v.source.padEnd(9)} ${dim(v.device.padEnd(7))} ${String(v.pages.length).padStart(2)} pg ${dim(`${String(v.engaged).padStart(4)}s`)}  ${v.did.length ? green(v.did.join(", ")) + "  " : ""}${dim(v.pages.slice(0, 4).join(" → "))}`),
  }, v => trailLines(v, now, { dim, green, yellow }), "nobody yet today",
  snap.visitors.length > shown.length ? `${snap.visitors.length}, newest ${shown.length} shown` : shown.length);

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
  out.push({ buttons: [{ label: "✓ Clear", action: "dismiss", color: "7" }, ...(r.url ? [{ label: "↗ Gmail thread", action: "open", color: "7" }] : [])] });
  out.push({ text: "d clear · o open the Gmail thread · ⏎ close", style: dim });
  return out;
}

function runDetails(r, { dim }) {
  const out = [];
  for (const x of r.sent) out.push(`sent → ${x.brand}${x.email ? ` <${x.email}>` : ""}${x.source ? dim(` · ${x.source}`) : ""}`);
  for (const b of r.followups) out.push({ text: `follow-up → ${typeof b === "string" ? b : b.brand}`, style: dim });
  for (const x of r.skipped) out.push({ text: `skipped ${typeof x === "string" ? x : `${x.brand}: ${x.reason}`}`, style: dim, max: 2 });
  if (!out.length) out.push({ text: "nothing sent", style: dim });
  out.push({ buttons: [{ label: "✓ Clear", action: "dismiss", color: "7" }] });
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

/** A listing in review, in full: approving stands for having read it, so no text here has a line limit. */
function jobDetails(j, now, { dim, yellow }, busy) {
  const d = j.details;
  const out = [
    { text: `submitted ${clock(j.created_at, now)} by ${j.submitter_email ?? "?"}${j.status === "needs_changes" ? " · waiting on the brand's answers" : ""}`, style: dim },
    `pay: ${money(j) || "not stated"}${d?.compensation_type ? dim(` (${d.compensation_type}${d.cash_amount ? `, $${d.cash_amount} guaranteed` : ""})`) : ""}${j.closing_at ? ` · closes ${j.closing_at.slice(0, 10)}` : dim(" · no closing date")}`,
    `applies via: ${j.application_email || j.application_url || "?"}`,
  ];
  if (j.edit_of) {
    out.push({ text: "changes to a live listing, which stays up as it is until you approve:", style: yellow });
    for (const c of j.changes ?? []) {
      const span = changedSpan(c.from, c.to);
      out.push({ text: `${c.label}: ${span.from || "(empty)"}`, style: dim });
      out.push({ text: `→ ${span.to || "(empty)"}` });
    }
    if (!j.changes?.length) out.push({ text: "no differences found", style: dim });
  }
  if (j.company_website) out.push(`site: ${j.company_website}`);
  if (j.compensation_text && j.compensation_text !== money(j)) out.push({ text: `pay details: ${j.compensation_text}` });
  if (d) {
    if (d.description) out.push({ text: d.description });
    for (const [label, value] of [["deliverables", d.deliverables], ["eligibility", d.eligibility], ["usage rights", d.usage_rights]]) {
      if (value) out.push({ text: `${label}: ${value}` });
      else out.push({ text: `${label}: missing`, style: yellow });
    }
    if (d.featured_paid) out.push({ text: "★ paid Featured: rejecting refunds the brand", style: yellow });
  }
  for (const f of j.review_flags) out.push({ text: `⚑ ${typeof f === "string" ? f : f.message ?? f.code ?? JSON.stringify(f)}`, style: yellow });
  if (j.review_notes) out.push({ text: `notes: ${j.review_notes}`, style: dim });
  if (busy) out.push({ text: busy, style: dim });
  else {
    out.push({ buttons: reviewButtons(j) });
    out.push({ text: `tap a button, or y approve · x reject${canAskForChanges(j) ? " · e ask for changes" : ""} · o review page · ⏎ close`, style: dim });
  }
  return out.map(d => (d.buttons ? d : { ...(typeof d === "string" ? { text: d } : d), max: Infinity }));
}

/** Changes can be asked once a listing is in the queue, and never of a paid Featured listing (the site refuses). */
export function canAskForChanges(j) {
  return j.status === "pending_review" && !j.details?.featured_paid;
}

export function reviewButtons(j) {
  return [
    { label: "✓ Approve", action: "publish", color: "1;30;42" },
    { label: "✗ Reject", action: "reject", color: "1;37;41" },
    ...(canAskForChanges(j) ? [{ label: "? Ask for changes", action: "clarify", color: "1;30;43" }] : []),
    { label: "↗ Review page", action: "open", color: "7" },
  ];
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
  // sections: a section opened or closed by hand (name → bool), else OPEN_SECTIONS. free: scrolled by the wheel (a swipe on
  // a phone), so the view stays where it was scrolled to instead of jumping back to the selected row.
  // undo: the outreach rows the last clear hid.
  return { selected: null, expanded: new Set(), sections: {}, scroll: 0, free: false, prompt: null, busy: {}, undo: [] };
}

/** Lays the view out for a terminal: { lines, state, hits } where hits maps screen rows to row keys. */
export function render(snap, state, { width, height, color = true, changes = [], footer = "", status }) {
  const { header, body } = viewLines(snap, state, { width, color, changes });
  const rows = [];
  for (const line of body) if (line.kind === "row" && rows.at(-1) !== line.key) rows.push(line.key);
  const selected = state.selected && rows.includes(state.selected) ? state.selected : rows.find(r => !r.startsWith("section:")) ?? rows[0] ?? null;
  const prompt = state.prompt ? promptLines(state.prompt, width, color) : null;
  const room = Math.max(1, height - 3 - (prompt ? prompt.length : 0));
  let scroll = state.scroll;
  const at = body.findIndex(l => l.kind === "row" && l.key === selected);
  let last = at;
  while (last + 1 < body.length && body[last + 1].key === selected && body[last + 1].kind !== "row") last++;
  // An open row taller than the screen: page up/down scroll through it instead of moving the selection.
  const long = at !== -1 && last - at + 1 > room;
  if (at !== -1 && !state.free) {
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
    if (line.key) hits.push({ row: lines.length, key: line.key, buttons: line.buttons });
    lines.push(text);
  }
  while (lines.length < height - 1 - (prompt ? prompt.length : 0)) lines.push("");
  if (prompt) {
    for (const p of prompt) {
      if (p.buttons) hits.push({ row: lines.length, key: "prompt", buttons: p.buttons });
      lines.push(cut(p.text, width));
    }
  }
  const more = body.length > room ? `${scroll + 1}–${Math.min(body.length, scroll + room)} of ${body.length}` : "";
  // On a phone the position goes first, so it isn't the part that gets cut.
  const foot = !more ? (status ?? footer) : width < NARROW ? `${more} · ${status ?? footer}` : `${status ?? footer}  ${more}`;
  lines.push(cut(paint("2", color)(foot), width));
  return { lines, hits, rows, long, state: { ...state, selected, scroll } };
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
      else if (mouse[4] === "M" && (button & 3) === 0 && !(button & 32)) out.push({ type: "click", row: Number(mouse[3]) - 1, col: Number(mouse[2]) - 1 });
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
      y: "review:publish", x: "review:reject", e: "review:clarify",
      d: "dismiss", D: "dismiss-all", u: "undo",
      1: "section:review", 2: "section:outreach", 3: "section:sent", 4: "section:clicks", 5: "section:postings",
      6: "section:visitors", 7: "section:signups",
    };
    if (keys[ch]) out.push({ type: "key", key: keys[ch] });
    i++;
  }
  return out;
}

/** Applies one input; returns the next state and an effect for main.mjs (quit, refresh, clear, open, admin, dismiss, undo, notice) or null. */
export function apply(state, input, layout) {
  const result = step(state, input, layout);
  const scrolls = input.type === "wheel" || (layout.long && ["pageup", "pagedown"].includes(input.key)) || result.effect?.notice;
  return scrolls ? result : { ...result, state: { ...result.state, free: false } };
}

function step(state, input, layout) {
  const { rows, hits, page, sections } = layout;
  const at = Math.max(0, rows.indexOf(state.selected));
  const select = i => ({ ...state, selected: rows[Math.max(0, Math.min(rows.length - 1, i))] ?? null });
  const toggle = (key, open) => {
    if (key.startsWith("section:")) {
      const name = key.slice(8);
      return { ...state, selected: key, sections: { ...state.sections, [name]: open ?? !sectionOpen(state, name) } };
    }
    const expanded = new Set(state.expanded);
    if (open ?? !expanded.has(key)) expanded.add(key); else expanded.delete(key);
    return { ...state, selected: key, expanded };
  };
  if (input.type === "wheel") return { state: { ...state, scroll: Math.max(0, state.scroll + input.delta), free: true }, effect: null };
  if (input.type === "click") {
    const hit = hits.find(h => h.row === input.row);
    const button = hit?.buttons?.find(b => input.col >= b.from && input.col < b.to);
    if (hit?.key === "prompt") return { state, effect: button ? { prompt: button.action } : null };
    if (button) {
      if (button.action === "open") return { state: { ...state, selected: hit.key }, effect: { open: hit.key } };
      if (button.action === "dismiss") return { state: { ...state, selected: hit.key }, effect: { dismiss: hit.key } };
      if (button.action === "dismiss-all") return { state, effect: { dismiss: "all" } };
      if (button.action === "undo") return { state, effect: "undo" };
      return { state: { ...state, selected: hit.key }, effect: { review: button.action, key: hit.key } };
    }
    if (!hit || !rows.includes(hit.key)) return { state, effect: null };
    return { state: toggle(hit.key), effect: null };
  }
  if (input.type !== "key") return { state, effect: null };
  const k = input.key;
  if (k.startsWith("review:")) {
    // Only on a listing in review, and only once its details are open: a stray key never approves anything.
    const ok = state.selected && state.expanded.has(state.selected) && (layout.reviewKeys ?? []).includes(state.selected);
    // y approves only while the Approve button, which comes after all of the listing's text, is on screen.
    if (ok && k === "review:publish" && !hits.some(h => h.key === state.selected && h.buttons?.some(b => b.action === "publish"))) {
      return { state, effect: { notice: "scroll to the end of the listing to approve it (page down or swipe)" } };
    }
    return { state, effect: ok ? { review: k.slice(7), key: state.selected } : null };
  }
  if (k.startsWith("section:")) {
    const first = sections[k.slice(8)];
    return { state: first ? { ...state, selected: first } : state, effect: null };
  }
  if (layout.long && (k === "pageup" || k === "pagedown")) {
    return { state: { ...state, scroll: Math.max(0, state.scroll + (k === "pagedown" ? page : -page)), free: true }, effect: null };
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
    case "dismiss": return { state, effect: isOutreachRow(state.selected) ? { dismiss: state.selected } : null };
    case "dismiss-all": return { state, effect: { dismiss: "all" } };
    case "quit": case "refresh": case "clear": case "undo": return { state, effect: k };
    case "open": case "admin": return { state, effect: state.selected ? { [k]: state.selected } : null };
    default: return { state, effect: null };
  }
}

/** Where Tab and 1–7 land: a section's first row when it is open, else its title. */
export function sectionStarts(snap, rows) {
  const firstOf = prefixes => rows.find(r => prefixes.some(p => r.startsWith(p)));
  const reviewIds = new Set(snap.review.map(j => `job:${j.id}`));
  const starts = {
    review: rows.find(r => reviewIds.has(r)),
    outreach: firstOf(["reach:", "run:"]),
    sent: firstOf(["app:"]),
    clicks: firstOf(["click:"]),
    postings: rows.find(r => r.startsWith("job:") && !reviewIds.has(r)),
    visitors: firstOf(["visit:"]),
    signups: firstOf(["user:"]),
  };
  for (const name of SECTIONS) starts[name] ??= rows.find(r => r === `section:${name}`);
  return starts;
}

/** Where o (open) and a (admin) go for a row. */
export function urlFor(snap, key, admin = false) {
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  if (kind === "job") {
    const isReview = snap.review.some(j => j.id === id);
    // /dashboard/admin/jobs/:id only redirects to the review queue; each listing there has an #job-<id> anchor.
    return admin || isReview ? `${SITE}/dashboard/admin/opportunities#job-${id}` : `${SITE}/jobs/${id}`;
  }
  if (kind === "click" || kind === "app") {
    const a = [...snap.sent, ...snap.clicks].find(x => x.id === key);
    return a?.jobId ? (admin ? `${SITE}/dashboard/admin/opportunities#job-${a.jobId}` : `${SITE}/jobs/${a.jobId}`) : null;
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

// ── Review prompts (reject reason, questions for the brand) ───────────────────

const MAX_QUESTIONS = 4;

/** The prompt a review action opens, or null when it needs none (approve is one tap). */
export function promptFor(action, job) {
  const name = `${job.company} — ${job.title}`;
  if (action === "reject") return { action, key: `job:${job.id}`, name, text: "", questions: [] };
  if (action === "clarify") return { action, key: `job:${job.id}`, name, text: "", questions: [] };
  return null;
}

/** Types into the prompt: { prompt } to keep going, { submit } to send, { cancel: true }, or { error }. */
export function editPrompt(prompt, data) {
  let p = { ...prompt, questions: [...prompt.questions] };
  for (let i = 0; i < data.length; i++) {
    const ch = data[i];
    if (data.startsWith("\x1b[<", i)) { // a tap while typing: main.mjs handles it through parseInput
      const m = /^\x1b\[<\d+;\d+;\d+[Mm]/.exec(data.slice(i));
      if (m) { i += m[0].length - 1; continue; }
    }
    if (data.startsWith("\x1b[200~", i) || data.startsWith("\x1b[201~", i)) { i += 5; continue; }
    if (data.startsWith("\x1b[", i)) { // arrows and other keys: ignored
      const m = /^\x1b\[[0-9;?]*[A-Za-z~]/.exec(data.slice(i));
      if (m) { i += m[0].length - 1; continue; }
    }
    if (ch === "\x1b" || ch === "\x03") return { cancel: true };
    if (ch === "\x7f" || ch === "\b") { p.text = [...p.text].slice(0, -1).join(""); continue; }
    if (ch === "\x15") { p.text = ""; continue; }
    if (ch === "\r" || ch === "\n") {
      const r = submitPrompt(p);
      if (r.prompt && !r.error) { p = r.prompt; continue; }
      return r;
    }
    if (ch >= " ") p.text += ch;
  }
  return { prompt: p };
}

/** ⏎ or the prompt's send button: a reject goes with its (optional) reason; a question is added, and ⏎ on an empty line sends them. */
export function submitPrompt(p) {
  const text = p.text.trim();
  if (p.action === "reject") return { submit: { action: "reject", key: p.key, ...(text ? { rejectionReason: text } : {}) } };
  if (text && text.length < 3) return { prompt: p, error: "a question needs at least 3 characters" };
  const questions = text ? [...p.questions, { field: "general", message: text }] : p.questions;
  if (text && questions.length < MAX_QUESTIONS) return { prompt: { ...p, text: "", questions } };
  if (!questions.length) return { prompt: p, error: "write a question for the brand first" };
  return { submit: { action: "clarify", key: p.key, questions } };
}

/** The prompt's "add and send" button: the line being typed becomes the last question, and they all go. */
export function sendPrompt(p) {
  const text = p.text.trim();
  if (p.action === "reject") return submitPrompt(p);
  if (text && text.length < 3) return { prompt: p, error: "a question needs at least 3 characters" };
  const questions = (text ? [...p.questions, { field: "general", message: text }] : p.questions).slice(0, MAX_QUESTIONS);
  if (!questions.length) return { prompt: p, error: "write a question for the brand first" };
  return { submit: { action: "clarify", key: p.key, questions } };
}

function promptLines(p, width, color) {
  const dim = paint("2", color);
  const bold = paint("1", color);
  const label = p.action === "reject"
    ? `Reject ${p.name}? Reason for the brand (optional, emailed to them):`
    : `Ask for changes, question ${p.questions.length + 1} of ${MAX_QUESTIONS}${p.questions.length ? " (⏎ on an empty line sends)" : ""} · ${p.name}`;
  const shown = [...p.text].slice(-(width - 4)).join("");
  const send = p.action === "reject" ? "✗ Reject" : p.questions.length && !p.text.trim() ? `? Send ${p.questions.length}` : "+ Add question";
  const buttons = [
    { label: send, action: "submit", color: p.action === "reject" ? "1;37;41" : "1;30;43" },
    ...(p.action === "clarify" && p.text.trim() && p.questions.length ? [{ label: `? Add and send ${p.questions.length + 1}`, action: "send", color: "1;30;43" }] : []),
    { label: "Cancel", action: "cancel", color: "7" },
  ];
  let text = " ";
  const spans = [];
  for (const b of buttons) {
    const l = ` ${b.label} `;
    spans.push({ from: visibleWidth(text), to: visibleWidth(text) + l.length, action: b.action });
    text += `${color ? `${ESC}${b.color}m${l}${ESC}0m` : `[${b.label}]`}  `;
  }
  return [
    { text: bold(cut(` ${label}`, width)) },
    ...p.questions.map((q, i) => ({ text: dim(cut(`   ${i + 1}. ${q.message}`, width)) })),
    { text: ` › ${shown}${color ? `${ESC}7m ${ESC}0m` : "_"}` },
    { text: `${text}${dim("esc cancels")}`, buttons: spans },
  ];
}
