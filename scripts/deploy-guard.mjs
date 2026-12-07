#!/usr/bin/env node
// Records which version of each ugc.community Worker is live before a deploy,
// and rolls both back to it when the deploy or its live checks fail.
//
//   node scripts/deploy-guard.mjs record [--env staging]   # before uploading
//   node scripts/deploy-guard.mjs rollback "reason"        # after a failure
//   node scripts/deploy-guard.mjs status [--env staging]   # live version of each Worker
//
// `record` writes .deploy-guard.json (gitignored); `rollback` reads it, so it
// rolls back the same environment. D1 migrations are not undone: the Deploy
// workflow applies them before the code, and they must work with the previous
// code anyway (CLAUDE.md: add tables and columns, drop or rename later).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const STATE = ".deploy-guard.json";
const WORKERS = [
  { label: "app", config: "wrangler.jsonc" },
  { label: "public", config: "wrangler.public.jsonc" },
];

const [command, ...rest] = process.argv.slice(2);
const envIndex = rest.indexOf("--env");
const env = envIndex === -1 ? undefined : rest[envIndex + 1];

function wrangler(args) {
  return execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** The single version serving 100% of a Worker's traffic, or null (no deployment, or a split rollout). */
function liveVersion(worker, environment) {
  const out = wrangler(["deployments", "status", "--json", "--config", worker.config, ...(environment ? ["--env", environment] : [])]);
  const versions = JSON.parse(out.slice(out.indexOf("{"))).versions ?? [];
  return versions.length === 1 && versions[0].percentage === 100 ? versions[0].version_id : null;
}

if (command === "record" || command === "status") {
  const live = Object.fromEntries(WORKERS.map(w => [w.label, liveVersion(w, env)]));
  for (const [label, version] of Object.entries(live)) console.log(`${label}: ${version ?? "(no single live version)"}`);
  if (command === "record") writeFileSync(STATE, `${JSON.stringify({ env: env ?? null, at: new Date().toISOString(), live }, null, 2)}\n`);
} else if (command === "rollback") {
  const reason = rest.filter((_, i) => i !== envIndex && i !== envIndex + 1).join(" ") || "deploy failed its checks";
  let state;
  try { state = JSON.parse(readFileSync(STATE, "utf8")); } catch { console.error(`deploy-guard: no ${STATE}; nothing to roll back to`); process.exit(1); }
  let failed = false;
  for (const worker of WORKERS) {
    const target = state.live[worker.label];
    const environment = state.env ?? undefined;
    if (!target) { console.error(`deploy-guard: ${worker.label} had no single live version before the deploy; leaving it`); failed = true; continue; }
    const now = liveVersion(worker, environment);
    if (now === target) { console.log(`${worker.label}: already on ${target}`); continue; }
    try {
      wrangler(["rollback", target, "--config", worker.config, ...(environment ? ["--env", environment] : []), "--yes", "--message", `Automatic rollback: ${reason}`.slice(0, 100)]);
      const after = liveVersion(worker, environment);
      if (after !== target) throw new Error(`still serving ${after}`);
      console.log(`${worker.label}: rolled back ${now} -> ${target}`);
    } catch (error) {
      console.error(`deploy-guard: ${worker.label} rollback to ${target} failed: ${error.stderr || error.message}`);
      failed = true;
    }
  }
  process.exit(failed ? 1 : 0);
} else {
  console.error("Usage: deploy-guard.mjs record|status [--env staging] | rollback \"reason\"");
  process.exit(2);
}
