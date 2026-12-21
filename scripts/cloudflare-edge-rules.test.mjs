import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { isProbePath, merge, customRules, PAGE_PREFIXES } from "./cloudflare-edge-rules.mjs";

// Every path the site serves: app routes ([param] segments filled in) and public files.
function sitePaths() {
  const paths = [];
  const walk = (dir, visit) => { for (const name of readdirSync(dir)) { const full = join(dir, name); statSync(full).isDirectory() ? walk(full, visit) : visit(full); } };
  walk("app", file => {
    if (!/\/(page|route)\.tsx?$/.test(file) && !/\.(ts|tsx)$/.test(file)) return;
    const route = "/" + relative("app", file).split("/").slice(0, -1)
      .filter(segment => !/^\(.*\)$/.test(segment))
      .map(segment => segment.replace(/^\[\[?\.{0,3}([^\]]+)\]?\]$/, "x-$1")).join("/");
    paths.push(route.replace(/\/$/, "") || "/");
  });
  walk("public", file => paths.push("/" + relative("public", file)));
  return [...new Set(paths)];
}

test("no page, route or public file of the site counts as a probe", () => {
  const blocked = sitePaths().filter(isProbePath);
  assert.deepEqual(blocked, []);
});

test("the probes scanners sent in December 2026 are blocked", () => {
  for (const path of ["/.env", "/.env.production", "/var/www/.env", "/.git/HEAD", "/.ssh/id_ed25519", "/.azure/accessTokens.json",
    "/info.php", "/config.php.old", "/wp-login.php", "/wp-content/debug.log", "/aws.env", "/database.yml", "/backup.7z", "/server.key", "/dump.sql"])
    assert.ok(isProbePath(path), path);
  for (const path of ["/", "/jobs", "/jobs.rss", "/.well-known/mcp.json", "/openapi.json", "/tutorials/platform-setup/content.md", "/ugc-creators/some-creator-1ae479"])
    assert.ok(!isProbePath(path), path);
});

test("page prefixes cover the public board and leave the API to its own limiter", () => {
  assert.ok(PAGE_PREFIXES.includes("/jobs") && PAGE_PREFIXES.includes("/ugc-creators"));
  assert.ok(!PAGE_PREFIXES.some(prefix => prefix.startsWith("/api") || prefix === "/mcp"));
});

test("merge replaces our rules and keeps everyone else's", () => {
  const existing = [
    { id: "a", ref: "ugc-block-probes", expression: "old", action: "block", version: "3", last_updated: "x" },
    { id: "b", ref: "someone-else", expression: "ip.src eq 1.2.3.4", action: "block", version: "1", last_updated: "x" },
  ];
  const merged = merge(existing, customRules("secret"));
  assert.deepEqual(merged.map(rule => rule.ref), ["ugc-skip-rate-limit", "ugc-block-probes", "someone-else"]);
  assert.equal(merged[2].id, "b");
  assert.equal(merged[2].version, undefined);
  assert.deepEqual(merge(existing, []).map(rule => rule.ref), ["someone-else"]);
});
