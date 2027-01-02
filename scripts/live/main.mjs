#!/usr/bin/env node
/**
 * ugc live: ugc.community's analytics, postings and applications, live. It only SELECTs from prod D1; reviews go
 * through the site (see Reviewing below).
 *
 *   node scripts/live/main.mjs              print it once
 *   node scripts/live/main.mjs --json       the snapshot as JSON (for scripts and scripts/live/ugc.lua)
 *   node scripts/live/main.mjs --watch [s]  interactive full-screen view, re-read every s seconds (default 15)
 *
 * In the view: ↑/↓ (j/k) select, ⏎/space/click open or close a row's details, ←/→ close/open, Tab or 1–7 jump to a
 * section, o opens the row on the site (a: in admin) on the device running Rex, r re-reads, c clears changes, q quits.
 *
 * Clearing outreach: d (or ✓ Clear in an open row) clears an outreach reply or run, D (or ✓ Clear all) clears them all,
 * u (or ↩ Undo clear) brings the last ones back. A cleared reply returns if the brand writes again. It only hides rows
 * here: nothing changes in Gmail. Kept in cleared.json next to the outreach files.
 *
 * Reviewing: open a posting under "Needs review" (tap it) to read it, then tap ✓ Approve (publishes it as submitted),
 * ✗ Reject (asks for an optional reason for the brand) or ? Ask for changes (asks for 1–4 questions); with the details
 * open, y / x / e do the same. These are the only writes, and they go through POST /api/admin/live-review, which sends
 * the same emails and refunds as the admin page. It needs the LIVE_REVIEW_TOKEN Worker secret, kept on this Mac in the
 * keychain: `security add-generic-password -U -s ugc-live-review -a ugc.community -w <token>`
 * (or set UGC_LIVE_REVIEW_TOKEN). Without it the view stays read-only.
 * An approved posting leaves the view, even while it waits for the brand to confirm its address.
 * Rex: scripts/live/ugc.lua adds "ugc: Live" (this view in a tab) and "ugc: Postings…" to the palette.
 */
import { execFile } from "node:child_process";
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  NARROW, apply, sanitizeDeep, buildOutreach, buildSnapshot, clearRows, dropSeen, editPrompt, frame, initialState, markSeen, parseInput, promptFor, queries, render,
  restoreRows, sectionStarts, selectAfterClear, sendPrompt, submitPrompt, tabStatus, trackChanges, urlFor, viewLines,
} from "./core.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const WRANGLER = join(ROOT, "node_modules/.bin/wrangler");
/** Where the brand outreach tasks keep their files (agents-cron ugc-brand-outreach and ugc-outreach-inbox). */
const OUTREACH = process.env.UGC_OUTREACH_DIR ?? join(homedir(), "dev/ugc-metrics/outreach");
const SITE = process.env.UGC_SITE ?? "https://ugc.community";

function run(cmd, args, timeout, env = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || stdout || err.message).trim().split("\n").filter(Boolean).slice(-2).join(" ")));
      else resolve(stdout);
    });
  });
}

/**
 * One wrangler call for every query (~1.5 s from the mini, measured 2026-12-07).
 * Its debug log is off: at 3 MB per read, every 15 s, it can write 17 GB a day to ~/.wrangler/logs. Errors still
 * reach the view through stderr. Set WRANGLER_WRITE_LOGS=true to get the logs back.
 */
export async function readSnapshot(now = new Date()) {
  const started = Date.now();
  const out = await run(WRANGLER, ["d1", "execute", "ugc-job-board", "--remote", "--json", "--command", queries(now).join(";\n")], 45_000, { WRANGLER_WRITE_LOGS: process.env.WRANGLER_WRITE_LOGS ?? "false" });
  const results = JSON.parse(out.slice(out.indexOf("[")));
  const snap = buildSnapshot(results.map(r => r.results ?? []), now);
  snap.outreach = buildOutreach(await readOutreach(), [...snap.review, ...snap.postings], now);
  const clean = sanitizeDeep(snap);
  clean.readMs = Date.now() - started;
  return clean;
}

/** The outreach files; any that are missing or unreadable are left out. */
async function readOutreach() {
  const text = name => readFile(join(OUTREACH, name), "utf8").catch(() => null);
  const parse = t => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
  const names = (await readdir(join(OUTREACH, "runs")).catch(() => [])).filter(n => n.endsWith(".json")).sort().slice(-4);
  const runs = (await Promise.all(names.map(async n => parse(await text(join("runs", n)))))).filter(Boolean);
  return { contactsCsv: await text("contacts.csv"), inbox: parse(await text("inbox.json")), runs, cleared: await readCleared().catch(() => ({})) };
}

/** The outreach rows cleared in the view: {} when none were. An unreadable file throws, so a clear never overwrites it. */
async function readCleared() {
  const text = await readFile(join(OUTREACH, "cleared.json"), "utf8").catch(e => {
    if (e.code === "ENOENT") return "{}";
    throw e;
  });
  return JSON.parse(text);
}

/** Changes cleared.json, whole or not at all (written aside, then renamed). */
async function updateCleared(change) {
  const file = join(OUTREACH, "cleared.json");
  const next = change(await readCleared());
  await writeFile(`${file}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
  await rename(`${file}.tmp`, file);
}

/** The review token: UGC_LIVE_REVIEW_TOKEN, else the macOS keychain item "ugc-live-review". */
async function reviewToken() {
  if (process.env.UGC_LIVE_REVIEW_TOKEN) return process.env.UGC_LIVE_REVIEW_TOKEN.trim();
  return (await run("/usr/bin/security", ["find-generic-password", "-s", "ugc-live-review", "-w"], 5_000).catch(() => "")).trim() || null;
}

/** Approve, reject or ask for changes through the site (lib/job-board/live-review.ts). Returns the site's answer. */
export async function sendReview(body) {
  const token = await reviewToken();
  if (!token) throw new Error("no review token (see the top of scripts/live/main.mjs)");
  const started = Date.now();
  const response = await fetch(`${SITE}/api/admin/live-review`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "ugc-live" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? `the site answered ${response.status}`);
  return { ...result, ms: Date.now() - started };
}

function openUrl(url) {
  // In Rex, `rex open` opens it on the device whose app shows the tab (MacBook, phone); elsewhere, on this Mac.
  const viaRex = process.env.REX_BLOCK ? run("rex", ["open", url], 15_000) : Promise.reject(new Error("no rex"));
  return viaRex.catch(() => run("/usr/bin/open", [url], 15_000));
}

async function watch(seconds) {
  const out = process.stdout;
  const input = process.stdin;
  let state = initialState();
  let snap = null;
  let error = null;
  let changes = [];
  let focused = null;
  let reading = false;
  let layout = { rows: [], hits: [], page: 10, sections: {} };
  let status;
  let statusTimer;
  const wideFooter = `↑↓ select · ⏎/tap details or a section · tab/1–7 sections · o open · a admin · d/D clear outreach · r refresh · c clear ✦ · q quit · every ${seconds}s`;
  const say = line => {
    status = line;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { status = undefined; draw(); }, 8000);
    draw();
  };

  const draw = () => {
    const width = out.columns ?? 120;
    const height = out.rows ?? 40;
    if (!snap) {
      out.write(`\x1b[H\x1b[2J${error ? `couldn't read ugc.community: ${error}` : "reading ugc.community…"}`);
      return;
    }
    const tail = error ? `read failed (showing ${new Date(snap.at).toLocaleTimeString()}): ${error}` : status;
    const footer = width < NARROW ? `tap to open/close · o open · r refresh · q quit` : `${wideFooter} · read ${snap.readMs} ms`;
    const screen = render(snap, state, { width, height, changes, footer, status: tail });
    state = screen.state;
    layout = {
      rows: screen.rows, hits: screen.hits, page: Math.max(1, height - 6), sections: sectionStarts(snap, screen.rows),
      reviewKeys: snap.review.map(j => `job:${j.id}`), long: screen.long,
    };
    out.write(frame(screen.lines) + tabStatus(snap, changes));
  };
  const refresh = async () => {
    if (reading) return;
    reading = true;
    try {
      const next = await readSnapshot();
      changes = trackChanges(snap, next, changes);
      if (focused) changes = markSeen(changes);
      snap = next;
      error = null;
    } catch (e) {
      error = e.message;
    } finally {
      reading = false;
    }
    draw();
  };

  const setBusy = (key, text) => {
    const busy = { ...state.busy };
    if (text) busy[key] = text; else delete busy[key];
    state = { ...state, busy };
  };
  const review = async ({ key, action, ...rest }) => {
    const job = snap.review.find(j => `job:${j.id}` === key);
    if (!job) return say("that posting is no longer waiting for review");
    const name = `${job.company} — ${job.title}`;
    const doing = { publish: "approving", reject: "rejecting", clarify: "asking for changes on" }[action];
    setBusy(key, `${doing} it…`);
    say(`${doing} ${name}…`);
    try {
      const result = await sendReview({ id: job.id, expectedUpdatedAt: job.updated_at, action, ...rest });
      const done = { publish: result.status === "held" ? `approved; it goes live by itself once the brand confirms ${result.waitingOn.join(" and ")}` : `approved and live (campaign ${result.campaignKey})`, reject: "rejected; the brand gets an email", clarify: "sent the brand your questions" }[action];
      say(`✓ ${name}: ${done} · ${result.ms} ms`);
      await refresh();
    } catch (e) {
      say(`✗ ${name}: ${e.message}`);
    } finally {
      setBusy(key, null);
      draw();
    }
  };
  /** Hides outreach rows (or brings the last ones back) and redraws from the files, without re-reading D1. */
  const changeCleared = async (change, done) => {
    try {
      await updateCleared(change);
      snap = { ...snap, outreach: sanitizeDeep(buildOutreach(await readOutreach(), [...snap.review, ...snap.postings], new Date())) };
      done();
    } catch (e) {
      say(`couldn't update the cleared list: ${e.message}`);
    }
  };
  const dismiss = key => {
    const rows = [...(snap.outreach?.items ?? []), ...(snap.outreach?.runs ?? [])].filter(r => key === "all" || r.id === key);
    if (!rows.length) return say("no outreach to clear");
    const ids = rows.map(r => r.id);
    void changeCleared(cleared => clearRows(cleared, rows, new Date()), () => {
      changes = changes.filter(c => !ids.includes(c.key));
      state = { ...state, undo: ids, selected: selectAfterClear(layout.rows, state.selected, ids) };
      say(`✓ cleared ${rows.length === 1 ? rows[0].brand ?? "the weekly run" : `${rows.length} outreach rows`} · u undo`);
    });
  };
  const undoClear = () => {
    const ids = state.undo;
    if (!ids.length) return say("nothing to undo");
    void changeCleared(cleared => restoreRows(cleared, ids), () => {
      state = { ...state, undo: [], selected: ids[0] };
      say(`brought back ${ids.length} outreach row${ids.length === 1 ? "" : "s"}`);
    });
  };
  const startReview = (action, key) => {
    if (action === "open") return;
    const job = snap.review.find(j => `job:${j.id}` === key);
    if (!job) return say("that posting is no longer waiting for review");
    if (state.busy[key]) return say("already on it…");
    const prompt = promptFor(action, job);
    if (prompt) state = { ...state, prompt };
    else void review({ key, action });
  };
  const promptResult = r => {
    if (r.cancel) { state = { ...state, prompt: null }; return say("cancelled"); }
    if (r.error) say(r.error);
    if (r.prompt) state = { ...state, prompt: r.prompt };
    if (r.submit) { state = { ...state, prompt: null }; void review(r.submit); }
  };

  out.write("\x1b[?1049h\x1b[?25l\x1b[?1000h\x1b[?1006h\x1b[?1004h");
  let timer;
  await new Promise(resolve => {
    const quit = () => {
      clearInterval(timer);
      out.write("\x1b]7501;state=clear\x1b\\\x1b[?1004l\x1b[?1006l\x1b[?1000l\x1b[?25h\x1b[?1049l");
      if (input.isTTY) input.setRawMode(false);
      input.pause();
      resolve();
    };
    if (input.isTTY) {
      input.setRawMode(true);
      input.resume();
      input.on("data", chunk => {
        const data = chunk.toString();
        // While a review prompt is open, typing goes to it; taps still work (its buttons, or a row).
        if (state.prompt && !/^\x1b\[<\d+;\d+;\d+[Mm]/.test(data)) {
          promptResult(editPrompt(state.prompt, data));
          draw();
          return;
        }
        for (const event of parseInput(data)) {
          if (event.type === "focus") {
            focused = event.in;
            if (!event.in) changes = dropSeen(changes);
            continue;
          }
          if (!snap) { if (event.key === "quit") return quit(); continue; }
          changes = markSeen(changes);
          const result = apply(state, event, layout);
          state = result.state;
          const effect = result.effect;
          if (effect === "quit") return quit();
          if (effect === "refresh") { say("reading…"); void refresh(); }
          if (effect === "clear") changes = [];
          if (effect === "undo") undoClear();
          if (effect?.notice) say(effect.notice);
          else if (effect?.dismiss) dismiss(effect.dismiss);
          else if (effect?.prompt) {
            const p = state.prompt;
            if (p) promptResult(effect.prompt === "cancel" ? { cancel: true } : effect.prompt === "send" ? sendPrompt(p) : submitPrompt(p));
          } else if (effect?.review) startReview(effect.review, effect.key);
          else if (effect && typeof effect === "object") {
            const key = effect.open ?? effect.admin;
            const url = urlFor(snap, key, Boolean(effect.admin));
            if (!url) say("nothing to open for this row");
            else { say(`opening ${url}`); openUrl(url).catch(e => say(`couldn't open it: ${e.message}`)); }
          }
        }
        draw();
      });
    }
    process.once("SIGINT", quit);
    process.once("SIGTERM", quit);
    out.on("resize", draw);
    draw();
    void refresh();
    timer = setInterval(() => void refresh(), seconds * 1000);
  });
}

async function main(args) {
  if (args.includes("--help") || args.includes("-h")) {
    console.log("usage: node scripts/live/main.mjs [--json | --watch [seconds]]");
    return;
  }
  const w = args.indexOf("--watch");
  if (w !== -1) {
    const seconds = args[w + 1] && !args[w + 1].startsWith("-") ? Number(args[w + 1]) : 15;
    if (!(seconds >= 5 && seconds <= 600)) throw new Error("usage: --watch [seconds, 5-600]");
    if (!process.stdout.isTTY) throw new Error("--watch needs a terminal");
    return watch(seconds);
  }
  const snap = await readSnapshot();
  if (args.includes("--json")) {
    process.stdout.write(`${JSON.stringify(snap, null, 2)}\n`);
    return;
  }
  const color = Boolean(process.stdout.isTTY);
  const { header, body } = viewLines(snap, initialState(), { width: process.stdout.columns ?? 120, color });
  console.log([header, ...body.map(l => l.text)].join("\n"));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => {
    console.error(`ugc live: ${e.message}`);
    process.exit(1);
  });
}
