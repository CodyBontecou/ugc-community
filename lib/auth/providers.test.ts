import { test } from "node:test";
import assert from "node:assert/strict";
import { isPlaceholderEmail, signAppleClientSecret, visibleSocialProviders } from "./providers";

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

test("signs an Apple client secret that verifies with the key's public half", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
  // Stored the way a secrets UI often keeps it: newlines as literal "\n".
  const privateKey = `-----BEGIN PRIVATE KEY-----\\n${der.match(/.{1,64}/g)!.join("\\n")}\\n-----END PRIVATE KEY-----`;
  const jwt = await signAppleClientSecret({ teamId: "TEAM123456", keyId: "KEY1234567", clientId: "community.ugc.signin", privateKey, iat: 1_800_000_000 });
  const [header, payload, signature] = jwt.split(".");
  assert.deepEqual(decode(header), { alg: "ES256", kid: "KEY1234567" });
  assert.deepEqual(decode(payload), { iss: "TEAM123456", iat: 1_800_000_000, exp: 1_800_000_000 + 30 * 86400, aud: "https://appleid.apple.com", sub: "community.ugc.signin" });
  const valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, Buffer.from(signature, "base64url"), new TextEncoder().encode(`${header}.${payload}`));
  assert.ok(valid);
});

test("recognizes better-auth placeholder emails", () => {
  assert.ok(isPlaceholderEmail("7f3a@tiktok.placeholder.invalid"));
  assert.ok(!isPlaceholderEmail("creator@example.com"));
});

test("TikTok's button stays hidden until the app is public, unless asked for", () => {
  const saved = { ...process.env };
  Object.assign(process.env, { TIKTOK_CLIENT_KEY: "k", TIKTOK_CLIENT_SECRET: "s", LINKEDIN_CLIENT_ID: "l", LINKEDIN_CLIENT_SECRET: "l" });
  delete process.env.TIKTOK_PUBLIC;
  try {
    assert.ok(!visibleSocialProviders().includes("tiktok"));
    assert.ok(visibleSocialProviders({ showTikTok: true }).includes("tiktok"));
    assert.ok(visibleSocialProviders().includes("linkedin"));
    process.env.TIKTOK_PUBLIC = "1";
    assert.ok(visibleSocialProviders().includes("tiktok"));
  } finally {
    process.env = saved;
  }
});
