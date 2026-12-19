import assert from "node:assert/strict";
import { test } from "node:test";
import { applyOptions } from "./display";

const url = "https://brand.example/apply";
test("a listing with both an application email and a link offers quick apply and the brand's site", () => {
  assert.deepEqual(applyOptions({ id: "j1", application_url: url, email_apply_enabled: 1 }), { quick: true, site: "/go/j1", how: "Quick apply by email, or on the brand’s site" });
});
test("one way to apply, or none", () => {
  assert.deepEqual(applyOptions({ id: "j1", application_url: "", email_apply_enabled: 1 }), { quick: true, site: null, how: "Quick apply by email" });
  assert.deepEqual(applyOptions({ id: "j1", application_url: url, email_apply_enabled: 0 }), { quick: false, site: "/go/j1", how: "On the brand’s site" });
  assert.deepEqual(applyOptions({ id: "j1", application_url: "javascript:alert(1)" }), { quick: false, site: null, how: "See the brief" });
});
