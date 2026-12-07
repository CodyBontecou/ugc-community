#!/usr/bin/env node
// Times the dev loop and the build/deploy pipeline so changes to tooling can be
// compared against a baseline. Nothing here deploys or touches a database.
//
//   node scripts/measure-pipeline.mjs                 # all local steps
//   node scripts/measure-pipeline.mjs --only lint,typecheck
//   node scripts/measure-pipeline.mjs --ci 10         # also average the last 10 deploy runs on GitHub
//   node scripts/measure-pipeline.mjs --list
//
// Results print as a table and are saved to .perf/pipeline-<time>.json.
// Local steps run on a warm pnpm store and a warm machine; "cold" build steps
// delete .next/.open-next first so they resemble a fresh CI checkout.
import { spawn, execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";

const tests = ["auth", "email-list", "job-board", "analytics", "experiments", "agent-content", "public-api", "performance", "i18n", "seo", "creator-database"];

const steps = [
  { id: "install", cmd: "pnpm install --frozen-lockfile --config.confirmModulesPurge=false" },
  { id: "lint", cmd: "pnpm lint" },
  { id: "typecheck", cmd: "pnpm exec tsc --noEmit --incremental false -p tsconfig.json", note: "full check; not a separate CI step: next build also typechecks" },
  ...tests.map(t => ({ id: `test:${t}`, cmd: `pnpm run test:${t}`, group: "tests" })),
  { id: "build:cold", cmd: "pnpm build", clean: [".next"], note: "next build alone" },
  { id: "build:warm", cmd: "pnpm build", note: "same, reusing .next/cache" },
  { id: "cf:build:cold", cmd: "pnpm cf:build", clean: [".next", ".open-next"], note: "CI and Deploy build step" },
  { id: "dev:ready", dev: true, note: "next dev until Ready, then first hit of each route" },
];

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i === -1 ? undefined : (args[i + 1] ?? ""); };
if (args.includes("--list")) { for (const s of steps) console.log(s.id.padEnd(22), s.cmd ?? "next dev", s.note ? `  (${s.note})` : ""); process.exit(0); }
const only = flag("--only")?.split(",").filter(Boolean);
const selected = only ? steps.filter(s => only.some(o => s.id === o || s.id.startsWith(`${o}:`) || s.group === o)) : steps;
const ciRuns = flag("--ci");

function run(cmd) {
  return new Promise(resolve => {
    const start = performance.now();
    const child = spawn(cmd, { shell: true, env: { ...process.env, CI: "1", NEXT_TELEMETRY_DISABLED: "1" } });
    let tail = "";
    const keep = d => { tail = (tail + d).slice(-4000); };
    child.stdout.on("data", keep); child.stderr.on("data", keep);
    child.on("close", code => resolve({ seconds: (performance.now() - start) / 1000, code, tail }));
  });
}

const freePort = () => new Promise(r => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => r(port)); }); });

async function measureDev(routes = ["/", "/jobs", "/tutorials"]) {
  const port = await freePort();
  const start = performance.now();
  const child = spawn("pnpm", ["exec", "next", "dev", "-p", String(port)], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, detached: true });
  let out = "";
  const ready = await new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), 120_000);
    child.on("close", () => { clearTimeout(timer); resolve(null); });
    const onData = d => { out += d; if (/Ready in|✓ Ready/.test(out)) { clearTimeout(timer); resolve((performance.now() - start) / 1000); } };
    child.stdout.on("data", onData); child.stderr.on("data", onData);
  });
  const hits = {};
  if (ready !== null) for (const route of routes) {
    const t = performance.now();
    const res = await fetch(`http://localhost:${port}${route}`).catch(e => ({ status: String(e) }));
    if (res.text) await res.text();
    hits[route] = { seconds: +((performance.now() - t) / 1000).toFixed(2), status: res.status };
  }
  try { process.kill(-child.pid, "SIGTERM"); } catch {}
  return { seconds: ready ?? NaN, code: ready === null ? 1 : 0, hits, tail: ready === null ? out.slice(-4000) : "" };
}

function ciAverages(limit) {
  const ids = JSON.parse(execFileSync("gh", ["run", "list", "--workflow", "deploy.yml", "--status", "success", "--limit", String(limit), "--json", "databaseId,createdAt,updatedAt"], { encoding: "utf8" }));
  const sums = {}, total = [];
  for (const run of ids) {
    total.push((Date.parse(run.updatedAt) - Date.parse(run.createdAt)) / 1000);
    const jobs = JSON.parse(execFileSync("gh", ["api", `repos/{owner}/{repo}/actions/runs/${run.databaseId}/jobs`], { encoding: "utf8" })).jobs;
    for (const job of jobs) for (const s of job.steps) {
      if (!s.started_at || !s.completed_at) continue;
      const k = `${job.name} | ${s.name}`;
      (sums[k] ??= []).push((Date.parse(s.completed_at) - Date.parse(s.started_at)) / 1000);
    }
  }
  const avg = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
  const stepsOut = Object.entries(sums).map(([k, v]) => ({ step: k, avg: avg(v), max: Math.max(...v) })).filter(s => s.avg >= 1).sort((a, b) => b.avg - a.avg);
  return { runs: ids.length, wallClockAvg: avg(total), steps: stepsOut };
}

// A running `next dev` in this checkout keeps its files in .next/dev and blocks
// a second dev server, so cold builds (which delete .next) and the dev step are
// skipped while one is up.
async function runningDevServer() {
  try {
    const lock = JSON.parse(await readFile(".next/dev/lock", "utf8"));
    process.kill(lock.pid, 0);
    return lock;
  } catch { return null; }
}

const results = [];
for (const step of selected) {
  const dev = (step.clean || step.dev) && await runningDevServer();
  if (dev) {
    console.log(`${step.id.padEnd(22)} … skipped: next dev is running here (pid ${dev.pid}, ${dev.appUrl}); stop it to measure this step`);
    results.push({ id: step.id, cmd: step.cmd ?? "next dev", skipped: `next dev running (pid ${dev.pid})` });
    continue;
  }
  for (const dir of step.clean ?? []) await rm(dir, { recursive: true, force: true });
  process.stdout.write(`${step.id.padEnd(22)} … `);
  const r = step.dev ? await measureDev() : await run(step.cmd);
  console.log(`${r.seconds.toFixed(1)}s${r.code ? `  FAILED (exit ${r.code})` : ""}`);
  if (r.hits) for (const [route, h] of Object.entries(r.hits)) console.log(`${"".padEnd(24)}${route} first hit ${h.seconds}s (${h.status})`);
  if (r.code) console.log(r.tail.split("\n").slice(-15).join("\n"));
  results.push({ id: step.id, cmd: step.cmd ?? "next dev", seconds: +r.seconds.toFixed(2), ok: r.code === 0, ...(r.hits && { hits: r.hits }) });
}

const testTotal = results.filter(r => r.id.startsWith("test:")).reduce((s, r) => s + r.seconds, 0);
if (testTotal) console.log(`${"tests (sum)".padEnd(22)}   ${testTotal.toFixed(1)}s`);

let ci;
if (ciRuns !== undefined) {
  ci = ciAverages(Number(ciRuns) || 10);
  console.log(`\nGitHub deploy runs: ${ci.runs}, average wall clock ${ci.wallClockAvg}s`);
  for (const s of ci.steps) console.log(`  ${String(s.avg).padStart(6)}s avg ${String(s.max).padStart(5)}s max  ${s.step}`);
}

const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
const report = { at: new Date().toISOString(), commit, host: os.hostname(), cpus: os.cpus().length, node: process.version, results, ci };
await mkdir(".perf", { recursive: true });
const file = `.perf/pipeline-${report.at.replace(/[:.]/g, "-")}.json`;
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nSaved ${file}`);
