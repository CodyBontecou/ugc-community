import assert from "node:assert/strict";
import test from "node:test";
import { APPLY_LINK_REL, applyLink } from "./display";

test("outbound Apply links carry ugc.community utm tags and keep the brand's own parameters", () => {
  const url = new URL(applyLink("https://brand.example/apply?tab=ugc#form", "job_123")!);
  assert.equal(url.origin + url.pathname, "https://brand.example/apply");
  assert.equal(url.hash, "#form");
  assert.equal(url.searchParams.get("tab"), "ugc");
  assert.equal(url.searchParams.get("utm_source"), "ugc.community");
  assert.equal(url.searchParams.get("utm_medium"), "referral");
  assert.equal(url.searchParams.get("utm_campaign"), "job_board");
  assert.equal(url.searchParams.get("utm_content"), "job_123");
});

test("a utm parameter already on the stored link is not overwritten", () => {
  const url = new URL(applyLink("https://brand.example/apply?utm_campaign=spring", "job_1")!);
  assert.equal(url.searchParams.get("utm_campaign"), "spring");
  assert.equal(url.searchParams.get("utm_source"), "ugc.community");
});

test("unsafe links are still refused", () => {
  for (const value of ["javascript:alert(1)", "mailto:jobs@brand.example", "https://user:pw@brand.example/", "not a url"]) assert.equal(applyLink(value, "job_1"), null, value);
});

test("Apply links let the destination see the referrer", () => {
  assert.doesNotMatch(APPLY_LINK_REL, /noreferrer/);
  assert.match(APPLY_LINK_REL, /noopener/);
});
