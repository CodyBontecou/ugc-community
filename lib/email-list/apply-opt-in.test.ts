import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";

const confirmations: string[] = [], signups: string[] = [];
let failSignup = false;
mock.module("./http.ts", { namedExports: {
  sendConfirmation: async (_request: Request, result: { kind: string; subscriber: { email: string } }) => { if (result.kind === "pending") confirmations.push(result.subscriber.email); },
  recordSignup: async (_request: Request, result: { kind: string }, source: string) => { if (failSignup) throw new Error("analytics down"); if (result.kind === "pending" || result.kind === "subscribed") signups.push(source); },
} });
const { subscribeApplicant } = await import("./apply-opt-in");

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;
before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });
const request = new Request("https://ugc.community/api/job-board/applications/job-1", { method: "POST" });
const row = (email: string) => db.prepare("SELECT status, source, user_id FROM email_subscribers WHERE email=? AND list='jobs'").bind(email).first<{ status: string; source: string; user_id: string | null }>();

test("a verified applicant who ticked the box is on the jobs list at once, from 'applied'", async () => {
  await subscribeApplicant(request, db, { id: "creator-1", email: "Gia@Example.com", emailVerified: true });
  assert.deepEqual(await row("gia@example.com"), { status: "subscribed", source: "applied", user_id: "creator-1" });
  assert.deepEqual(signups, ["applied"]);
  assert.deepEqual(confirmations, [], "no confirmation email: the account's address is verified");
  // Ticking it again on a later application changes nothing and isn't counted twice.
  await subscribeApplicant(request, db, { id: "creator-1", email: "gia@example.com", emailVerified: true });
  assert.deepEqual(signups, ["applied"]);
});

test("an unverified account gets the usual confirmation email", async () => {
  await subscribeApplicant(request, db, { id: "creator-2", email: "new@example.com", emailVerified: false });
  assert.equal((await row("new@example.com"))?.status, "pending");
  assert.deepEqual(confirmations, ["new@example.com"]);
});

test("a failure is logged, never thrown, so the application still succeeds", async () => {
  failSignup = true;
  await assert.doesNotReject(subscribeApplicant(request, db, { id: "creator-3", email: "x@example.com", emailVerified: true }));
  failSignup = false;
});
