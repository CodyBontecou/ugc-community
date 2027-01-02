import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// Every list shows signed-out visitors only its newest few items (lib/public-site/list-lock.ts), so copy must not say the
// homepage feed or the full /jobs list can be browsed without an account. Job pages, creator profiles, the Markdown feed, API and MCP stay open.
const CLAIM = /no account|without (?:an|a) account|without signing in|no sign-?up|not need an account|needs? no account/i;
const JOBS_LINK = /\]\(\/(?:jobs)?\)|href="\/(?:jobs)?"/;
const OPEN_SURFACE = /free account|a free one|newest|markdown|\bapi\b|\bmcp\b|\bcli\b/i;

export function lockedClaims(file: string, text: string) {
  const lines = text.split("\n");
  const hits: string[] = [];
  lines.forEach((line, i) => {
    if (!CLAIM.test(line)) return;
    const window = lines.slice(i, i + 4).join("\n");
    if (JOBS_LINK.test(window) && !OPEN_SURFACE.test(window)) hits.push(`${file}:${i + 1}: ${line.trim().slice(0, 120)}`);
  });
  return hits;
}

const root = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

test("copy never says a full jobs list is open without an account", () => {
  const files = [
    ...readdirSync(path.join(root, "content/tutorials")).filter(f => f.endsWith(".mdx")).map(f => `content/tutorials/${f}`),
    "app/(auth)/sign-in/page.tsx", "public/llms.txt", "app/site-content.md/route.ts",
    ...readdirSync(path.join(root, "lib/agent-content")).filter(f => f.endsWith(".ts") && !f.endsWith(".test.ts")).map(f => `lib/agent-content/${f}`),
  ];
  assert.deepEqual(files.flatMap(f => lockedClaims(f, read(f))), []);
});

test("the claim check flags the old wording and accepts the corrected wording", () => {
  const old = "You search ugc.community in four steps, and you do not need an account to browse.\n\n1. Open the [public jobs feed](/jobs) and search by keyword.";
  assert.equal(lockedClaims("old.mdx", old).length, 1);
  assert.equal(lockedClaims("old.mdx", "[Browse current UGC jobs](/jobs) for free, with no account").length, 1);
  assert.equal(lockedClaims("old.mdx", "[Browse current UGC jobs](/) for free, with no account").length, 1);
  assert.equal(lockedClaims("ok.mdx", "[See the newest UGC jobs](/) with no account (a free account shows them all)").length, 0);
  assert.equal(lockedClaims("ok.mdx", "No account needed to read listings; a free account shows every [/jobs](/jobs) result.").length, 0);
});
