import assert from "node:assert/strict";
import { mock, test } from "node:test";

let session: { user: { id: string; email: string } } | null = null;
let bindingReads = 0;
const saved: unknown[][] = [];
const outcomes: unknown[][] = [];
mock.module("../../lib/analytics/server.ts", { namedExports: { recordOutcome: async (...args: unknown[]) => { outcomes.push(args); } } });
const shadowScored: unknown[][] = [];
mock.module("../../lib/job-board/decision-shadow-context.ts", { namedExports: { shadowScore: async (...args: unknown[]) => { shadowScored.push(args); } } });
mock.module("../../lib/auth/session.ts", { namedExports: { getServerSession: async () => session } });
let accountStatus = "active";
mock.module("../../lib/job-board/active-account.ts", { namedExports: { isActiveAccount: async () => accountStatus === "active" } });
mock.module("../../lib/job-board/bindings.ts", { namedExports: { spaceMediaBucket: async () => "test-bucket" } });
mock.module("../../lib/job-board/access.ts", { namedExports: { boardBindings: async () => { bindingReads++; return { JOB_BOARD: "test-db" }; } } });
mock.module("../../lib/job-board/listing-emails.ts", { namedExports: { domainTakesMail: async (email: string) => !email.endsWith("@gmial.con"), sendDueConfirmations: async () => ({}) } });
class SubmissionError extends Error {}
let failNext = false;
mock.module("../../lib/job-board/store.ts", { namedExports: { SubmissionError, submitStructuredJob: async (...args: unknown[]) => { if (failNext) { failNext = false; throw new SubmissionError("Your application link returns \"not found\". Check it and try again."); } saved.push(args); return "new-job"; } } });
const { POST } = await import("../../app/api/job-board/submissions/route");
const { structuredInput } = await import("./fixtures/structured-submission");
const input = { ...structuredInput({ contactEmail: "hiring@example.com" }), userId: "spoofed-user" };
const request = (body: string) => new Request("https://ugc.community/api/job-board/submissions", { method: "POST", headers: { "Content-Type": "application/json" }, body });

test("anonymous submissions are rejected before validation or storage", async () => {
  for (const body of [JSON.stringify(input), "invalid json"]) {
    const response = await POST(request(body));
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /account or sign in/);
  }
  assert.equal(bindingReads, 0);
  assert.equal(saved.length, 0);
  assert.equal(outcomes.length, 0);
});

test("signed-in submissions use the session account and retain the private contact email", async () => {
  session = { user: { id: "authenticated-brand", email: "account@example.com" } };
  const response = await POST(request(JSON.stringify(input)));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: "new-job", status: "pending_review" });
  assert.deepEqual(saved[0][2], { id: "authenticated-brand", email: "hiring@example.com" });
  assert.deepEqual(saved[0][5], { bucket: "test-bucket" }, "example video thumbnails go to the media bucket");
  const invalid = await POST(request("invalid json"));
  assert.equal(invalid.status, 400);
  assert.equal(saved.length, 1);
  assert.equal(outcomes.length, 1);
  assert.equal(outcomes[0][1], "job_submitted");
  assert.equal(outcomes[0][4], "new-job");
  assert.deepEqual(shadowScored, [["job", "new-job"]]);
});

test("incomplete structured terms are refused with the field to fix", async () => {
  session = { user: { id: "authenticated-brand", email: "account@example.com" } };
  const before = saved.length;
  const noAmount = await POST(request(JSON.stringify({ ...input, pay: { ...input.pay, amount: null } })));
  assert.equal(noAmount.status, 400);
  assert.deepEqual(await noAmount.json(), { error: "Enter the guaranteed amount", field: "pay.amount" });
  const freeText = await POST(request(JSON.stringify({ ...input, deliverables: "One video" })));
  assert.equal(freeText.status, 400);
  assert.equal(saved.length, before);
});

test("a dead application link is refused with a message the brand can act on", async () => {
  session = { user: { id: "authenticated-brand", email: "account@example.com" } };
  failNext = true;
  const response = await POST(request(JSON.stringify(input)));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).field, "applicationUrl");
});

test("a domain that can't receive mail is refused at its field, before saving", async () => {
  session = { user: { id: "brand-user", email: "brand@example.com" } };
  const before = saved.length;
  const response = await POST(request(JSON.stringify({ ...input, contactEmail: "me@gmial.con" })));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).field, "contactEmail");
  assert.equal(saved.length, before);
});

test("suspended and banned accounts cannot submit", async () => {
  session = { user: { id: "authenticated-brand", email: "account@example.com" } };
  const before = saved.length;
  for (const status of ["suspended", "banned"]) {
    accountStatus = status;
    assert.equal((await POST(request(JSON.stringify(input)))).status, 403);
  }
  accountStatus = "active";
  assert.equal(saved.length, before);
});
