#!/usr/bin/env node
// How long isobot's issues take from filing to live, stage by stage, from GitHub
// alone: issue labels, isobot's comments, the PR, and the Deploy run of the merge
// commit. Works for any repository isobot builds.
//
//   node scripts/measure-isobot-pipeline.mjs                       # this repo, last 30 days
//   node scripts/measure-isobot-pipeline.mjs --repo codybontecou/vox.md --days 60
//   node scripts/measure-isobot-pipeline.mjs --content             # include content-train pieces
//   --workflow <file>   the workflow whose push run means "live" (default deploy.yml; apps on a
//                       release train have none, so their totals stop at merge)
//
// Stages (each from the first time it happened):
//   approval  issue opened -> isobot:ready           (0 when isobot files it already approved)
//   queue     isobot:ready -> isobot:building        (claim and waiting for a build slot)
//   build     isobot:building -> PR opened           (builder, checks, review, fix rounds, retries)
//   merge     PR opened -> merged                    (CI wait, plus a person when isobot handed it over)
//   deploy    merged -> Deploy workflow finished     (only where a deploy.yml run exists for the merge commit)
// Not visible on GitHub: when the original email/Discord message arrived, before triage filed the issue.
//
// Results print as a table and are saved to .perf/isobot-<time>.json.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1]; };
const repo = flag("--repo") ?? execFileSync("gh", ["repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner"], { encoding: "utf8" }).trim();
const days = Number(flag("--days", "30"));
const withContent = args.includes("--content");
const workflow = flag("--workflow", "deploy.yml"); // the workflow whose push run means "live"
const since = new Date(Date.now() - days * 864e5);

const gh = (...a) => JSON.parse(execFileSync("gh", ["api", ...a], { encoding: "utf8", maxBuffer: 64 << 20 }));
const ghPages = path => gh("--paginate", "--slurp", path).flat();

const issues = ghPages(`repos/${repo}/issues?state=all&since=${since.toISOString()}&per_page=100`)
  .filter(i => !i.pull_request && new Date(i.created_at) >= since);

function origin(issue) {
  const body = issue.body || "";
  const labels = issue.labels.map(l => l.name);
  if (labels.includes("isobot:content")) return "content";
  const opened = /Opened by isobot's ([a-z -]+?)(?: and|[.,])/i.exec(body)?.[1];
  if (opened) return opened.trim();
  const source = /\*\*Source:\*\*\s*([^\n]{0,60})/.exec(body)?.[1];
  if (/discord/i.test(source || "")) return "discord";
  if (/email/i.test(source || "")) return "email";
  if (/github/i.test(source || "")) return "github issue";
  if (/app store/i.test(source || "")) return "app store";
  return labels.includes("isobot:auto") ? "isobot (other)" : "owner";
}

const at = t => (t ? new Date(t).getTime() : undefined);
const mins = (a, b) => (a !== undefined && b !== undefined && b >= a ? (b - a) / 60000 : undefined);

const rows = [];
for (const issue of issues) {
  const timeline = ghPages(`repos/${repo}/issues/${issue.number}/timeline?per_page=100`);
  const labelled = name => timeline.find(e => e.event === "labeled" && e.label?.name === name)?.created_at;
  if (!timeline.some(e => e.event === "labeled" && e.label?.name?.startsWith("isobot:"))) continue;
  const kind = origin(issue);
  if (kind === "content" && !withContent) continue;

  const comments = timeline.filter(e => e.event === "commented" && /isobot:runner|isobot (opened|merged|couldn't)|Automatic retry|PR pursuit|Release/.test(e.body || ""));
  // The PR: isobot's branch for this issue, or the one its "opened" comment links.
  const sameRepo = e => e.source?.issue?.repository?.full_name?.toLowerCase() === repo.toLowerCase();
  const prNumbers = new Set(timeline.filter(e => e.event === "cross-referenced" && e.source?.issue?.pull_request && sameRepo(e)).map(e => e.source.issue.number));
  const linked = /isobot opened https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)/.exec(comments.map(c => c.body).join("\n"))?.[1];
  if (linked) prNumbers.add(Number(linked));
  const prs = [...prNumbers].map(n => gh(`repos/${repo}/pulls/${n}`)).filter(p => p.head.ref.startsWith(`isobot/${issue.number}-`) || String(p.number) === linked);
  const pr = prs.find(p => p.merged_at) ?? prs.sort((a, b) => at(a.created_at) - at(b.created_at))[0];

  const handover = comments.find(c => /leaving the merge to you/.test(c.body));
  const reasons = handover ? [...handover.body.matchAll(/^\s*-\s+(.{0,90})/gm)].map(m => m[1].trim()).slice(0, 2) : [];
  const mergedByIsobot = comments.some(c => /isobot merged/.test(c.body));
  const failures = comments.filter(c => /couldn't finish/.test(c.body)).length;
  const retries = comments.filter(c => /Automatic retry|PR pursuit/.test(c.body)).length;

  let live, liveNote;
  if (pr?.merged_at && pr.merge_commit_sha) {
    let runs;
    try { runs = gh(`repos/${repo}/actions/workflows/${workflow}/runs?head_sha=${pr.merge_commit_sha}&per_page=5`).workflow_runs; }
    catch { runs = undefined; }
    const run = runs?.filter(r => r.event === "push").sort((a, b) => at(a.created_at) - at(b.created_at))[0];
    if (run?.conclusion === "success") live = run.updated_at;
    else liveNote = !runs ? `no ${workflow} workflow` : run ? `deploy ${run.conclusion ?? run.status}` : `no ${workflow} run`;
  }

  const t = {
    opened: at(issue.created_at), ready: at(labelled("isobot:ready")), building: at(labelled("isobot:building")),
    pr: at(pr?.created_at), merged: at(pr?.merged_at), live: at(live),
  };
  rows.push({
    number: issue.number, title: issue.title, origin: kind, state: issue.state,
    pr: pr?.number, mergedBy: pr?.merged_at ? (mergedByIsobot ? "isobot" : "person") : undefined,
    handover: reasons, failures, retries, liveNote,
    stages: {
      approval: mins(t.opened, t.ready), queue: mins(t.ready, t.building), build: mins(t.building, t.pr),
      merge: mins(t.pr, t.merged), deploy: mins(t.merged, t.live),
    },
    total: mins(t.opened, t.live ?? t.merged), totalTo: t.live ? "live" : t.merged ? "merged" : undefined,
    times: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v && new Date(v).toISOString()])),
  });
}

const fmt = m => (m === undefined ? "–" : m < 1 ? `${Math.round(m * 60)}s` : m < 120 ? `${Math.round(m)}m` : m < 2880 ? `${(m / 60).toFixed(1)}h` : `${(m / 1440).toFixed(1)}d`);
const stages = ["approval", "queue", "build", "merge", "deploy"];
console.log(`${repo}: ${rows.length} isobot issues opened in the last ${days} days${withContent ? "" : " (content pieces excluded; --content to include)"}\n`);
console.log(["#".padEnd(5), "origin".padEnd(15), ...stages.map(s => s.padStart(8)), "total".padStart(9), "  merged by / notes"].join(""));
for (const r of rows.sort((a, b) => a.number - b.number)) {
  const notes = [r.mergedBy, r.handover.length ? `handed over: ${r.handover[0]}` : "", r.failures ? `${r.failures} failed run(s)` : "", r.retries ? `${r.retries} retr${r.retries > 1 ? "ies" : "y"}` : "", r.liveNote ?? ""].filter(Boolean).join("; ");
  console.log([`#${r.number}`.padEnd(5), r.origin.slice(0, 14).padEnd(15), ...stages.map(s => fmt(r.stages[s]).padStart(8)), `${fmt(r.total)}${r.totalTo === "merged" ? "*" : ""}`.padStart(9), `  ${notes || (r.pr ? "" : r.state === "open" ? "in progress / no PR" : "no PR")}`].join(""));
}
const median = xs => { const s = xs.filter(x => x !== undefined).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : undefined; };
console.log(["median".padEnd(20), ...stages.map(s => fmt(median(rows.map(r => r.stages[s]))).padStart(8)), fmt(median(rows.map(r => r.total))).padStart(9)].join(""));
const auto = rows.filter(r => r.mergedBy === "isobot");
if (auto.length) console.log(["median, isobot-merged".padEnd(20), ...stages.map(s => fmt(median(auto.map(r => r.stages[s]))).padStart(8)), fmt(median(auto.map(r => r.total))).padStart(9)].join(""));
console.log(`\n* total to merge: no successful ${workflow} run found for the merge commit (no such workflow, deploys before it existed, or still running).`);

await mkdir(".perf", { recursive: true });
const file = `.perf/isobot-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
await writeFile(file, `${JSON.stringify({ at: new Date().toISOString(), repo, days, rows }, null, 2)}\n`);
console.log(`Saved ${file}`);
