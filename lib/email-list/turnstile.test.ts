import { test } from "node:test";
import assert from "node:assert/strict";
import { verifyTurnstile } from "./turnstile";

const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test("without a secret (local, staging) the check is skipped", async () => {
  assert.equal(await verifyTurnstile(undefined, null, { secret: "" }), "skipped");
});

test("a missing or oversized token is refused without calling Cloudflare", async () => {
  const never = (async () => { throw new Error("called"); }) as unknown as typeof fetch;
  assert.equal(await verifyTurnstile(undefined, null, { secret: "s", fetcher: never }), "missing");
  assert.equal(await verifyTurnstile("", null, { secret: "s", fetcher: never }), "missing");
  assert.equal(await verifyTurnstile("x".repeat(3000), null, { secret: "s", fetcher: never }), "missing");
});

test("Cloudflare's answer decides; the secret, token and IP are sent", async () => {
  let sent: URLSearchParams | null = null;
  const fetcher = (async (_url: string, init: RequestInit) => { sent = init.body as URLSearchParams; return new Response(JSON.stringify({ success: true })); }) as unknown as typeof fetch;
  assert.equal(await verifyTurnstile("tok", "203.0.113.9", { secret: "s", fetcher }), "ok");
  assert.equal(sent!.get("secret"), "s");
  assert.equal(sent!.get("response"), "tok");
  assert.equal(sent!.get("remoteip"), "203.0.113.9");
  assert.equal(await verifyTurnstile("tok", null, { secret: "s", fetcher: reply({ success: false, "error-codes": ["invalid-input-response"] }) }), "failed");
});

test("an unreachable or erroring siteverify is 'unavailable', not a pass", async () => {
  assert.equal(await verifyTurnstile("tok", null, { secret: "s", fetcher: reply({}, 500) }), "unavailable");
  assert.equal(await verifyTurnstile("tok", null, { secret: "s", fetcher: (async () => { throw new TypeError("network"); }) as unknown as typeof fetch }), "unavailable");
});
