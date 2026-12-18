import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { isAdmin, isStaff } from "./index";

const saved = process.env.ADMIN_EMAILS;
beforeEach(() => { process.env.ADMIN_EMAILS = "owner@example.com, Second@Example.com"; });
afterEach(() => { process.env.ADMIN_EMAILS = saved; });

test("staff is an admin or a plus-address alias of one", () => {
  assert.equal(isStaff("owner@example.com"), true);
  assert.equal(isStaff("owner+ugc-qa@example.com"), true);
  assert.equal(isStaff("second+qa@example.com"), true);
  assert.equal(isStaff("owner@other.com"), false);
  assert.equal(isStaff("owner+qa@other.com"), false);
  assert.equal(isStaff("someone+owner@example.com"), false);
  assert.equal(isStaff("brand@example.com"), false);
  assert.equal(isStaff(null), false);
  assert.equal(isStaff(""), false);
});

test("an alias is staff for analytics but never an admin", () => {
  assert.equal(isAdmin("owner+ugc-qa@example.com"), false);
  process.env.ADMIN_EMAILS = "";
  assert.equal(isStaff("owner+ugc-qa@example.com"), false);
});
