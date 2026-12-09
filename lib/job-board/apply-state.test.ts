import { test } from "node:test";
import assert from "node:assert/strict";
import { applyState } from "./apply-state";

const now = "2026-12-05T12:00:00.000Z";
const openJob = { status: "published", closing_at: "2026-12-20T00:00:00.000Z", application_email: "apply@example.com", application_url: "" };
const base = { job: openJob, open: true, existing: null, emailVerified: true, hasProfile: true, sentToday: 0, now };
const app = (status: "pending" | "sending" | "sent" | "failed", extra: { lease_until?: string | null; failure_retryable?: number } = {}) =>
  ({ status, created_at: "2026-12-05T09:00:00.000Z", lease_until: extra.lease_until ?? null, failure_retryable: extra.failure_retryable ?? 0 });

test("a verified creator with a profile gets the form", () => {
  assert.deepEqual(applyState(base), { kind: "form" });
});

test("each blocker names the step that unblocks it, in order", () => {
  assert.deepEqual(applyState({ ...base, emailVerified: false, hasProfile: false }), { kind: "unverified" });
  assert.deepEqual(applyState({ ...base, hasProfile: false }), { kind: "no-profile" });
  assert.deepEqual(applyState({ ...base, sentToday: 10 }), { kind: "limit" });
  assert.deepEqual(applyState({ ...base, sentToday: 9 }), { kind: "form" });
});

test("a listing without an email address sends the creator to the brand's site", () => {
  assert.deepEqual(applyState({ ...base, job: { ...openJob, application_email: null, application_url: "https://brand.example/apply" } }), { kind: "external", url: "https://brand.example/apply" });
});

test("a listing loaded with public fields (no address, only email_apply_enabled) still gets quick apply", () => {
  // The job page's Apply pop-up loads PUBLIC_FIELDS. Before this, it told every signed-in creator to apply on the
  // brand's site, so no quick application was ever sent from a job page (found 2026-12-08).
  const publicRow = { status: "published", closing_at: openJob.closing_at, email_apply_enabled: 1, application_url: "https://brand.example/apply" };
  assert.deepEqual(applyState({ ...base, job: publicRow }), { kind: "form" });
  assert.deepEqual(applyState({ ...base, job: publicRow, hasProfile: false }), { kind: "no-profile" });
  assert.deepEqual(applyState({ ...base, job: { ...publicRow, email_apply_enabled: 0 } }), { kind: "external", url: "https://brand.example/apply" });
});

test("a closed listing says when it closed; a removed one shows nothing", () => {
  const closed = { ...openJob, closing_at: "2026-11-14T00:00:00.000Z" };
  assert.deepEqual(applyState({ ...base, job: closed, open: false }), { kind: "closed", closedAt: closed.closing_at });
  assert.equal(applyState({ ...base, job: { ...openJob, status: "rejected" }, open: false }), null);
  assert.equal(applyState({ ...base, job: null, open: false }), null);
});

test("an earlier application decides the state before any blocker", () => {
  assert.deepEqual(applyState({ ...base, existing: app("sent"), sentToday: 10, hasProfile: false }), { kind: "sent", sentAt: "2026-12-05T09:00:00.000Z" });
  assert.deepEqual(applyState({ ...base, existing: app("sent"), job: null, open: false }), { kind: "sent", sentAt: "2026-12-05T09:00:00.000Z" });
  assert.deepEqual(applyState({ ...base, existing: app("sending", { lease_until: "2026-12-05T12:01:00.000Z" }) }), { kind: "sending" });
  assert.deepEqual(applyState({ ...base, existing: app("sending", { lease_until: "2026-12-05T11:59:00.000Z" }) }), { kind: "uncertain" });
  assert.deepEqual(applyState({ ...base, existing: app("failed") }), { kind: "uncertain" });
  assert.deepEqual(applyState({ ...base, existing: app("failed", { failure_retryable: 1 }), sentToday: 10 }), { kind: "retry" });
  assert.deepEqual(applyState({ ...base, existing: app("pending") }), { kind: "form" });
});

test("a saved application can't be retried once the listing closes", () => {
  assert.deepEqual(applyState({ ...base, existing: app("failed", { failure_retryable: 1 }), job: null, open: false }), { kind: "closed", closedAt: null });
});
