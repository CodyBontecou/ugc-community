import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import sitemap from "../../app/sitemap";
import { getTutorialBySlug } from "../tutorials";

// Search Console rejects sitemap URLs that redirect, error, or carry noindex.
// The live check is scripts/verify-sitemap.mjs; this guards the source.
const entries = sitemap();
const paths = entries.map(entry => new URL(entry.url).pathname);

test("sitemap URLs are unique, canonical ugc.community URLs", () => {
  for (const { url } of entries) assert.match(url, /^https:\/\/ugc\.community\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/, url);
  assert.equal(new Set(paths).size, paths.length);
});

test("sitemap lists no login-gated, redirecting, or noindex pages", () => {
  for (const path of paths) {
    const tutorial = path.match(/^\/tutorials\/([^/]+)$/);
    if (tutorial) continue;
    const file = `app${path === "/" ? "" : path}/page.tsx`;
    assert.ok(existsSync(file), `${path} has no page at ${file}`);
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /index:\s*false|noindex/, `${path} is marked noindex`);
    assert.doesNotMatch(source, /\bredirect\(|getServerSession/, `${path} redirects or requires a session`);
  }
  for (const gated of ["/post-job", "/dashboard", "/sign-in", "/apply-profile", "/database"]) assert.ok(!paths.includes(gated), gated);
});

test("every sitemap tutorial is prerendered so Workers never evaluate MDX at runtime", () => {
  const tutorials = paths.filter(path => path.startsWith("/tutorials/"));
  assert.ok(tutorials.length > 0);
  for (const path of tutorials) {
    const tutorial = getTutorialBySlug(path.slice("/tutorials/".length));
    assert.ok(tutorial, `${path} has no tutorial`);
    assert.ok(tutorial.html.length > 1000, `${path} has no prerendered HTML`);
    assert.doesNotMatch(tutorial.html, /noindex/);
  }
  assert.doesNotMatch(readFileSync("app/tutorials/[slug]/page.tsx", "utf8"), /next-mdx-remote/);
});
