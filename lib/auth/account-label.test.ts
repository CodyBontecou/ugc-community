import { test } from "node:test";
import assert from "node:assert/strict";
import { accountLabel } from "./account-label";

test("the header shows the display name, then the account name, then Dashboard", () => {
  assert.equal(accountLabel({ displayName: "Maya L.", name: "Maya Lopez" }), "Maya L.");
  assert.equal(accountLabel({ displayName: " ", name: "Maya Lopez" }), "Maya Lopez");
  assert.equal(accountLabel({ displayName: null, name: "" }), "Dashboard");
  assert.equal(accountLabel(null), "Dashboard");
});
