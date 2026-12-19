import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getPlatformProxy } from "wrangler";
import { agentReviewQueue, applyAgentDecision, agentDecisionSchema } from "../lib/job-board/agent-review";
import * as z from "zod";

const args = process.argv.slice(2), remote = args.includes("--remote"), keepGoing = args.includes("--keep-going");
const command = args.find(arg => !arg.startsWith("--"));
const file = args[args.indexOf("--file") + 1];
if (!["queue", "apply"].includes(command || "") || (command === "apply" && (!args.includes("--file") || !file))) {
  throw new Error("Usage: pnpm jobs:review queue [--remote] | apply --file <decision.json> [--remote] [--keep-going]");
}
const config = JSON.parse(await readFile(resolve("wrangler.jsonc"), "utf8"));
const configPath = resolve(`.wrangler/job-review-${remote ? "remote" : "local"}.jsonc`);
await mkdir(resolve(".wrangler"), { recursive: true });
await writeFile(configPath, JSON.stringify({ name: "ugc-job-board-review", compatibility_date: config.compatibility_date,
  compatibility_flags: ["nodejs_compat"],
  d1_databases: config.d1_databases.filter((item: { binding: string }) => item.binding === "JOB_BOARD")
    .map((item: object) => ({ ...item, remote })),
}));
const proxy = await getPlatformProxy<Pick<CloudflareEnv, "JOB_BOARD">>({ configPath, persist: { path: resolve(".wrangler/state/v3") } });
try {
  if (command === "queue") console.log(JSON.stringify(await agentReviewQueue(proxy.env.JOB_BOARD)));
  else {
    const raw = JSON.parse(await readFile(resolve(file), "utf8"));
    const items = z.array(z.unknown()).min(1).max(100).parse(Array.isArray(raw) ? raw : [raw]);
    // Without --keep-going the whole batch must be valid before anything is applied, as before.
    const decisions = keepGoing ? items : z.array(agentDecisionSchema).parse(items);
    // --keep-going applies every decision and reports each refusal, instead of stopping at the first one
    // (an unattended reviewer shouldn't lose a whole batch to one listing that changed since the queue read).
    let failed = 0;
    for (const decision of decisions) {
      const id = (decision as { review?: { id?: unknown } })?.review?.id;
      try {
        // applyAgentDecision validates the decision itself, so a malformed one is refused alone.
        await applyAgentDecision(proxy.env.JOB_BOARD, decision);
        console.log(JSON.stringify({ id, saved: true, location: remote ? "remote" : "local" }));
      } catch (error) {
        if (!keepGoing) throw error;
        failed++;
        console.log(JSON.stringify({ id: typeof id === "string" ? id : null, saved: false, error: error instanceof Error ? error.message.slice(0, 500) : String(error) }));
      }
    }
    if (failed) process.exitCode = 1;
  }
} finally { await proxy.dispose(); }
