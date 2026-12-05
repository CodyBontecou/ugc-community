import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import type { D1Database } from "@/cloudflare-env";
import { applyJobBoardMigrations } from "./test-migrations";
import { DECISIONS_URL, DECISION_MODEL, decide } from "@/lib/decisions/jev";
import { LISTING_QUESTIONS, jevDecider, listingState, scoreListing, scoreReportedSpace, spaceState, sweepListingScores } from "./decision-shadow";

const mf = new Miniflare({ modules: true, script: "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-07-25", d1Databases: ["JOB_BOARD"] });
const db = await mf.getD1Database("JOB_BOARD") as unknown as D1Database;

const sent: { url: string; headers: Headers; body: { model: string; state: Record<string, unknown>; questions: Record<string, unknown> } }[] = [];
let failNext = 0;
const fakeFetch = (async (url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  sent.push({ url, headers: new Headers(init.headers), body });
  if (failNext > 0) { failNext--; return Response.json({ error: { code: 429, message: "Rate limited" } }, { status: 429 }); }
  const answers = Object.fromEntries(Object.entries(body.questions as Record<string, { type: string; criteria?: unknown }>).map(([name, question]) =>
    [name, question.type === "noul" ? { type: "noul", noul: 0.12 }
      : question.type === "choice" ? { type: "choice", choice: Object.keys(question.criteria as object)[0], probabilities: { a: 0.9 }, confidence: 0.8 }
      : { type: "score", score: 0.4, probabilities: { 0: 0.6, 1: 0.4 }, legend: {}, confidence: 0.7 }]));
  return Response.json({ id: "dec_1", model: "typesafe/jev-1.13-20260917", answers, usage: { input_tokens: 476, output_tokens: 70, cost: 0.00002 } });
}) as unknown as typeof fetch;
const decider = jevDecider("test-key", fakeFetch);

async function job(id: string, overrides: { status?: string; createdAt?: string } = {}) {
  const now = overrides.createdAt ?? new Date().toISOString();
  await db.prepare(`INSERT INTO board_jobs (id, status, company, title, description, compensation_type, compensation_text, cash_amount, deliverables,
    eligibility, usage_rights, application_url, application_email, submitter_user_id, submitter_email, company_website, review_flags, created_at, updated_at)
    VALUES (?, ?, 'Glow Co', 'Skincare UGC video', 'Film a 30s routine', 'cash', '$150 per video', 150, '1 video', 'US creators', '30 days paid usage',
    'https://glow.example/apply', 'jobs@glow.example', 'submitter-1', 'founder@private.example', 'https://glow.example/',
    '[{"code":"repeat_submitter","message":"1 earlier submission from this account or brand website."}]', ?, ?)`)
    .bind(id, overrides.status ?? "pending_review", now, now).run();
}
const scoreRow = (type: string, id: string) => db.prepare("SELECT * FROM decision_scores WHERE subject_type=? AND subject_id=?").bind(type, id)
  .first<{ model: string | null; answers_json: string | null; error: string | null; attempts: number; cost: number | null }>();

before(async () => { await applyJobBoardMigrations(db); });
after(async () => { await mf.dispose(); });

test("decide posts the pinned model, state and questions with the key, and returns typed answers", async () => {
  const before = sent.length;
  const result = await decide("test-key", { a: 1 }, LISTING_QUESTIONS, { fetcher: fakeFetch });
  const request = sent[before];
  assert.equal(request.url, DECISIONS_URL);
  assert.equal(request.headers.get("authorization"), "Bearer test-key");
  assert.equal(request.body.model, DECISION_MODEL);
  assert.deepEqual(Object.keys(request.body.questions), Object.keys(LISTING_QUESTIONS));
  assert.equal(result.model, "typesafe/jev-1.13-20260917");
  assert.deepEqual(result.answers.scam, { type: "noul", noul: 0.12 });
  assert.equal(result.answers.recommendation.type, "choice");
  assert.equal(result.cost, 0.00002);
});

test("decide keeps unknown answer types instead of failing, and reports API errors", async () => {
  const odd = (async () => Response.json({ model: "m", answers: { x: { type: "box", box: [1, 2, 3, 4] } }, usage: { input_tokens: 1 } })) as unknown as typeof fetch;
  assert.deepEqual((await decide("k", {}, {}, { fetcher: odd })).answers.x, { type: "unknown" });
  const denied = (async () => Response.json({ error: { code: 402, message: "Insufficient credits" } }, { status: 402 })) as unknown as typeof fetch;
  await assert.rejects(decide("k", {}, {}, { fetcher: denied }), /402: Insufficient credits/);
});

test("the listing state carries what the listing shows, never the submitter's identity or contact email", async () => {
  await job("privacy");
  const row = await db.prepare("SELECT * FROM board_jobs WHERE id='privacy'").first();
  const state = listingState(row as never), text = JSON.stringify(state);
  assert.equal(state.brand, "Glow Co");
  assert.equal(state.application_email_domain, "glow.example");
  assert.deepEqual(state.automated_review_flags, ["1 earlier submission from this account or brand website."]);
  assert.ok(!text.includes("submitter-1") && !text.includes("founder@private.example") && !text.includes("jobs@glow.example"));
});

test("a listing is scored once; a failure is stored and retried by the sweep up to three times", async () => {
  await job("ok-job");
  assert.deepEqual(await scoreListing(db, "ok-job", decider), { ok: true });
  const first = await scoreRow("job", "ok-job");
  assert.equal(first?.model, "typesafe/jev-1.13-20260917");
  assert.equal(JSON.parse(first!.answers_json!).scam.noul, 0.12);
  failNext = 1;
  await scoreListing(db, "ok-job", decider); // a later failure must not overwrite a good score
  assert.equal((await scoreRow("job", "ok-job"))?.error, null);

  await job("flaky-job");
  failNext = 1;
  assert.deepEqual(await scoreListing(db, "flaky-job", decider), { ok: false });
  assert.match((await scoreRow("job", "flaky-job"))!.error!, /429/);
  failNext = 0;
  await sweepListingScores(db, decider);
  const retried = await scoreRow("job", "flaky-job");
  assert.equal(retried?.error, null);
  assert.equal(retried?.attempts, 2);

  await job("dead-job");
  failNext = 10;
  await scoreListing(db, "dead-job", decider);
  await sweepListingScores(db, decider);
  await sweepListingScores(db, decider);
  await sweepListingScores(db, decider);
  assert.equal((await scoreRow("job", "dead-job"))?.attempts, 3);
  failNext = 0;
});

test("the sweep only scores pending listings from the last week that have no score", async () => {
  await job("new-unscored");
  await job("published-unscored", { status: "published" });
  await job("old-unscored", { createdAt: new Date(Date.now() - 8 * 86400_000).toISOString() });
  await sweepListingScores(db, decider);
  assert.ok(await scoreRow("job", "new-unscored"));
  assert.equal(await scoreRow("job", "published-unscored"), null);
  assert.equal(await scoreRow("job", "old-unscored"), null);
});

test("a reported space is scored from its visible text, links and report reasons, and rescored later", async () => {
  await db.prepare("INSERT INTO users (id, name, email, created_at, updated_at) VALUES ('cr', 'cr', 'cr@example.test', 0, 0)").run();
  await db.prepare("INSERT INTO creator_spaces (user_id, html, css, enabled, updated_at) VALUES ('cr', ?, '', 1, 0)")
    .bind(`<style>p{color:red}</style><p>Send $50 in gift cards to unlock brand deals</p><a href="https://t.me/scammer">DM me</a>`).run();
  await db.prepare(`INSERT INTO creator_space_reports (id, user_id, reporter_key, reason, details, page, created_at) VALUES ('r1', 'cr', 'k1', 'scam', 'gift cards', 'share:x', 0)`).run();
  const before = sent.length;
  assert.deepEqual(await scoreReportedSpace(db, "cr", decider), { ok: true });
  const state = sent[before].body.state;
  assert.equal(state.page_text, "Send $50 in gift cards to unlock brand deals DM me");
  assert.deepEqual(state.links, ["https://t.me/scammer"]);
  assert.deepEqual(state.report_reasons, ["scam"]);
  assert.equal(JSON.parse((await scoreRow("space", "cr"))!.answers_json!).severity.type, "score");
  await scoreReportedSpace(db, "cr", decider);
  assert.equal(sent.length, before + 2);
  assert.equal((await scoreRow("space", "cr"))?.attempts, 1);
});

test("space state drops markup, scripts and non-web links", () => {
  const state = spaceState(`<script>alert(1)</script><h1>Hi&nbsp;there</h1><a href="javascript:x">x</a><a href='mailto:me@x.test'>mail</a>`, []);
  assert.equal(state.page_text, "Hi there x mail");
  assert.deepEqual(state.links, ["mailto:me@x.test"]);
});
