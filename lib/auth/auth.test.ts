import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "../job-board/test-migrations";

process.env.BETTER_AUTH_SECRET = "test-secret-test-secret-test-secret-0123";
process.env.BETTER_AUTH_URL = "http://localhost:3000";

const sent: { to: string; text?: string }[] = [];
mock.module("../../lib/email/transport.ts", {
  namedExports: { sendEmail: async (message: { to: string; text?: string }) => { sent.push(message); } },
});

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = (await mf.getBindings<{ JOB_BOARD: D1Database }>()).JOB_BOARD;
const { useAuthDatabaseForTests } = await import("./db");
const { auth } = await import("./index");

before(async () => {
  await applyJobBoardMigrations(db);
  useAuthDatabaseForTests(db);
});
after(async () => { useAuthDatabaseForTests(null); await mf.dispose(); });

const headers = () => new Headers({ origin: "http://localhost:3000" });

test("a magic link signs up a new user and the session resolves from D1", async () => {
  await auth.api.signInMagicLink({ body: { email: "new@example.com", callbackURL: "/dashboard" }, headers: headers() });
  const link = sent.at(-1)?.text?.match(/https?:\/\/\S+/)?.[0];
  assert.ok(link, "magic link email sent");
  const token = new URL(link).searchParams.get("token")!;

  const response = await auth.api.magicLinkVerify({ query: { token }, headers: headers(), asResponse: true });
  const cookie = response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  assert.match(cookie, /session_token=/);

  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  assert.equal(session?.user.email, "new@example.com");
  assert.equal(session?.user.role, "creator");
  assert.ok(session?.session.expiresAt instanceof Date);

  const row = await db.prepare("SELECT email_verified, status, typeof(created_at) AS t FROM users WHERE email=?").bind("new@example.com").first<{ email_verified: number; status: string; t: string }>();
  assert.deepEqual(row, { email_verified: 1, status: "active", t: "integer" });
  // The used verification token is gone.
  assert.equal((await db.prepare("SELECT count(*) AS n FROM verifications").first<{ n: number }>())?.n, 0);
});

test("signing in stores the browser but not the IP address", async () => {
  const from = new Headers({ origin: "http://localhost:3000", "x-forwarded-for": "203.0.113.7", "user-agent": "ip-test-browser" });
  await auth.api.signInMagicLink({ body: { email: "ip@example.com", callbackURL: "/dashboard" }, headers: from });
  const token = new URL(sent.at(-1)!.text!.match(/https?:\/\/\S+/)![0]).searchParams.get("token")!;
  await auth.api.magicLinkVerify({ query: { token }, headers: from, asResponse: true });
  const row = await db.prepare("SELECT ip_address, user_agent FROM sessions WHERE user_agent=?").bind("ip-test-browser").first();
  assert.deepEqual(row, { ip_address: null, user_agent: "ip-test-browser" });
});

test("rows written outside better-auth (epoch ms timestamps, 0/1 flags) are read back correctly", async () => {
  const now = Date.now();
  await db.batch([
    db.prepare("INSERT INTO users (id,name,email,email_verified,created_at,updated_at,role,status) VALUES (?,?,?,?,?,?,?,?)")
      .bind("seeded-user-1", "Ada", "ada@example.com", 1, now - 86400_000, now - 86400_000, "brand", "active"),
    db.prepare("INSERT INTO sessions (id,expires_at,token,created_at,updated_at,user_id) VALUES (?,?,?,?,?,?)")
      .bind("seeded-session-1", now + 3 * 86400_000, "seeded-token-1", now - 3600_000, now - 3600_000, "seeded-user-1"),
  ]);
  const ctx = await auth.$context;
  const found = await ctx.internalAdapter.findSession("seeded-token-1");
  assert.equal(found?.user.id, "seeded-user-1");
  assert.equal(found?.user.role, "brand");
  assert.ok(found?.session.expiresAt instanceof Date && found.session.expiresAt.getTime() > now);
});

test("deleting a user cascades to sessions and accounts", async () => {
  await db.prepare("PRAGMA foreign_keys = ON").run();
  await db.prepare("DELETE FROM users WHERE id=?").bind("seeded-user-1").run();
  assert.equal((await db.prepare("SELECT count(*) AS n FROM sessions WHERE user_id=?").bind("seeded-user-1").first<{ n: number }>())?.n, 0);
});

const { claimOrphanedListings } = await import("../job-board/relink");

async function seedJob(id: string, submitterUserId: string | null, submitterEmail: string) {
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, company, title, description, submitter_user_id, submitter_email, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).bind(id, "Brand", "Role", "Brief", submitterUserId, submitterEmail, now, now).run();
}
const owner = (id: string) => db.prepare("SELECT submitter_user_id AS u, updated_at AS t FROM board_jobs WHERE id=?").bind(id).first<{ u: string | null; t: string }>();

test("signing in with a verified email takes over that email's listings from before the D1 move, and nothing else", async () => {
  const now = Date.now();
  await db.prepare("INSERT INTO users (id,name,email,email_verified,created_at,updated_at,role,status) VALUES (?,?,?,?,?,?,?,?)")
    .bind("live-owner", "Live", "other@example.com", 1, now, now, "brand", "active").run();
  await seedJob("orphan-1", "neon-user-1", "Brand@Example.com ");
  await seedJob("orphan-2", "neon-user-2", "brand@example.com");
  await seedJob("owned", "live-owner", "brand@example.com"); // an account that exists keeps its listing
  await seedJob("someone-else", "neon-user-3", "else@example.com");
  const before = await owner("orphan-1");

  await auth.api.signInMagicLink({ body: { email: "brand@example.com", callbackURL: "/dashboard" }, headers: headers() });
  const token = new URL(sent.at(-1)!.text!.match(/https?:\/\/\S+/)![0]).searchParams.get("token")!;
  const response = await auth.api.magicLinkVerify({ query: { token }, headers: headers(), asResponse: true });
  const cookie = response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  assert.ok(session);

  assert.equal((await owner("orphan-1"))?.u, session.user.id);
  assert.equal((await owner("orphan-2"))?.u, session.user.id);
  assert.equal((await owner("orphan-1"))?.t, before?.t, "the review's concurrency token is untouched");
  assert.equal((await owner("owned"))?.u, "live-owner");
  assert.equal((await owner("someone-else"))?.u, "neon-user-3");
});

test("an unverified email claims nothing", async () => {
  await seedJob("orphan-unverified", "neon-user-4", "unverified@example.com");
  assert.equal(await claimOrphanedListings(db, { id: "x", email: "unverified@example.com", emailVerified: false }), 0);
  assert.equal((await owner("orphan-unverified"))?.u, "neon-user-4");
});

test("an application draft's sign-in link is a magic link better-auth verifies: new account, verified, session, used once", async () => {
  const { draftSignInUrl } = await import("./draft-sign-in");
  const url = new URL(await draftSignInUrl({ email: "drafter@example.com", name: "Dee Drafter", callbackURL: "/api/job-board/application-drafts/d1/send", errorCallbackURL: "/jobs/j1/apply" }), "http://localhost:3000");
  assert.equal(url.pathname, "/api/auth/magic-link/verify");
  const query = Object.fromEntries(url.searchParams) as { token: string; callbackURL: string; errorCallbackURL: string };
  const response = await auth.api.magicLinkVerify({ query, headers: headers(), asResponse: true });
  assert.equal(response.status, 302);
  assert.equal(new URL(response.headers.get("location")!, "http://localhost:3000").pathname, "/api/job-board/application-drafts/d1/send");
  const cookie = response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  assert.equal(session?.user.email, "drafter@example.com");
  assert.equal(session?.user.name, "Dee Drafter");
  assert.equal(session?.user.emailVerified, true);
  const again = await auth.api.magicLinkVerify({ query, headers: headers(), asResponse: true });
  assert.match(again.headers.get("location") ?? "", /\/jobs\/j1\/apply\?error=INVALID_TOKEN/);
});

test("the mobile app signs in with an emailed code and uses the signed token", async () => {
  await auth.api.sendVerificationOTP({ body: { email: "app@example.com", type: "sign-in" }, headers: headers() });
  const code = sent.at(-1)?.text?.match(/\b\d{6}\b/)?.[0];
  assert.ok(code, "code emailed");
  const stored = await db.prepare("SELECT value FROM verifications WHERE identifier LIKE '%app@example.com%'").first<{ value: string }>();
  assert.ok(stored && !stored.value.includes(code), "stored hashed");

  const wrong = code === "000000" ? "111111" : "000000";
  await assert.rejects(auth.api.signInEmailOTP({ body: { email: "app@example.com", otp: wrong }, headers: headers() }));
  const response = await auth.api.signInEmailOTP({ body: { email: "app@example.com", otp: code }, headers: headers(), asResponse: true });
  const token = response.headers.get("set-auth-token");
  assert.ok(token?.includes("."), "signed token");

  const session = await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
  assert.equal(session?.user.email, "app@example.com");
  assert.equal(session?.user.emailVerified, true);
  // The raw token from the sessions table is not enough, and neither is one signed with another key.
  const raw = decodeURIComponent(token!).split(".")[0];
  assert.equal(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${raw}` }) }), null);
  assert.equal(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${raw}.${"A".repeat(43)}=` }) }), null);
  await assert.rejects(auth.api.signInEmailOTP({ body: { email: "app@example.com", otp: code }, headers: headers() }), "a code works once");

  // Signing out from the app ends the session.
  const out = await auth.handler(new Request("http://localhost:3000/api/auth/sign-out", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" }));
  assert.equal(out.status, 200);
  assert.equal(await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) }), null);
});

test("three wrong codes use up the emailed code", async () => {
  await auth.api.sendVerificationOTP({ body: { email: "guess@example.com", type: "sign-in" }, headers: headers() });
  const code = sent.at(-1)!.text!.match(/\b\d{6}\b/)![0], wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 3; i++) await assert.rejects(auth.api.signInEmailOTP({ body: { email: "guess@example.com", otp: wrong }, headers: headers() }));
  await assert.rejects(auth.api.signInEmailOTP({ body: { email: "guess@example.com", otp: code }, headers: headers() }));
});
