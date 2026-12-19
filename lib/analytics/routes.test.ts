import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import tutorialPaths from "@/content/tutorial-paths.generated.json";
import { analyticsPath } from "./browser";

// Every page in app/ (route groups dropped), as a URL with sample values for its dynamic segments.
function pages(dir = join(process.cwd(), "app")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith("api") && dir.endsWith(`${sep}app`) ? [] : pages(path);
    if (entry.name !== "page.tsx") return [];
    const route = relative(join(process.cwd(), "app"), dir).split(sep).filter(part => part && !/^\(.*\)$/.test(part));
    return ["/" + route.map(part => part === "[slug]" && route[0] === "tutorials" ? tutorialPaths[0].split("/").pop()! : part.replace(/^\[.+\]$/, "sample-1")).join("/")];
  });
}

test("every page the app serves is tracked (admin pages excepted: admin accounts are never recorded)", () => {
  const all = pages();
  assert.ok(all.length > 50, "found the app's pages");
  const missing = all.filter(path => !path.startsWith("/dashboard/admin") && analyticsPath(path) === null);
  assert.deepEqual(missing, [], "add these to STATIC_PATHS or DYNAMIC_ROUTES in lib/analytics/browser.ts");
});

test("dynamic segments are stored as templates, never their values", () => {
  assert.equal(analyticsPath("/advertise?utm_source=email"), "/advertise");
  assert.equal(analyticsPath("/collabs/confirm/secret-token"), "/collabs/confirm/:token");
  assert.equal(analyticsPath("/applications/abc123/profile"), "/applications/:id/profile");
  assert.equal(analyticsPath("/jobs/abc/apply/confirm?token=secret"), "/jobs/:id/apply/confirm");
  assert.equal(analyticsPath("/creator-profile/share-id/availability"), "/creator-profile/:id/availability");
  assert.equal(analyticsPath("/companies/nexa"), "/companies/:slug");
  assert.equal(analyticsPath("/ugc-jobs/beauty"), "/ugc-jobs/:tag");
  assert.equal(analyticsPath("/dashboard/jobs/abc"), "/dashboard/jobs/:id");
  assert.equal(analyticsPath("/jobs/sitemap.xml"), null);
  for (const template of ["/collabs/confirm/:token", "/companies/:slug", "/ugc-jobs/:tag"]) assert.equal(analyticsPath(template), template);
});
