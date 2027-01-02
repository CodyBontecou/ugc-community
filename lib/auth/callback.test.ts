import { test } from "node:test";
import assert from "node:assert/strict";
import { signInCallback } from "./callback";

test("sign-in keeps the destinations it allowed before", () => {
  for (const path of ["/apply-profile", "/dashboard/saved", "/jobs/abc-123", "/jobs/abc-123/apply", "/post-job"]) assert.equal(signInCallback(path), path);
  assert.equal(signInCallback("/database"), "/jobs");
  assert.equal(signInCallback(undefined), "/dashboard");
});

test("a listing's dashboard page from a brand email survives sign-in, without tracking parameters", () => {
  assert.equal(signInCallback("/dashboard/postings?job=579992cd-d077-41dd-a461-226f2c713e9b&utm_source=email&utm_campaign=listing-closing&utm_content=extend"),
    "/dashboard/postings?job=579992cd-d077-41dd-a461-226f2c713e9b");
  assert.equal(signInCallback("/dashboard/postings?job=j1&offer=1&utm_campaign=results"), "/dashboard/postings?job=j1&offer=1");
  assert.equal(signInCallback("/dashboard/postings?job=j1&offer=featured&utm_campaign=new-applicants"), "/dashboard/postings?job=j1&offer=featured");
  assert.equal(signInCallback("/dashboard/postings?job=j1&offer=other"), "/dashboard/postings?job=j1");
  assert.equal(signInCallback("/dashboard/postings"), "/dashboard/postings");
});

test("the free-account box under a list returns to that list", () => {
  for (const path of ["/", "/jobs", "/ugc-creators", "/ugc-jobs/tiktok"]) assert.equal(signInCallback(path), path);
  for (const path of ["/ugc-jobs/../admin", "/ugc-creators//evil.example", "/ugc-jobs/a?next=//evil"]) assert.equal(signInCallback(path), "/dashboard", path);
});

test("anything else lands on the dashboard", () => {
  for (const path of ["https://evil.example/dashboard/postings", "//evil.example/x", "/\\evil.example", "/dashboard/postings?job=<script>",
    "/dashboard/admin/opportunities", "/dashboard/postings/../admin", "/api/auth/sign-out", "javascript:alert(1)", ""]) {
    assert.equal(signInCallback(path), "/dashboard", path);
  }
});

test("a brand back from the job form's checkout returns to its posted listing", () => {
  assert.equal(signInCallback("/post-job?posted=abc-1&featured=success"), "/post-job?posted=abc-1&featured=success");
  assert.equal(signInCallback("/post-job?posted=abc-1&featured=x&next=//evil"), "/post-job?posted=abc-1&featured=cancelled");
  assert.equal(signInCallback("/post-job?posted=../admin"), "/dashboard");
});
