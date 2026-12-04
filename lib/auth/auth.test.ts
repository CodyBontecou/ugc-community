import { after, before, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";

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
  const sql = await readFile(new URL("../../migrations/job-board/0007_auth.sql", import.meta.url), "utf8");
  for (const statement of sql.replace(/^--.*$/gm, "").split(";").filter(s => s.trim())) await db.prepare(statement).run();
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
