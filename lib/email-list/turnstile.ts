/**
 * Cloudflare Turnstile on the email sign-up forms (lib/email-list/enhance.ts gets the token in the browser).
 *
 * Why: from 2026-12-11 a script posted strangers' addresses to the sign-up form ("subscription bombing"). Blocking
 * hosting networks (./abuse.ts) stopped the Vultr share; the rest came through consumer VPN networks we can't block.
 * A sign-up now needs a Turnstile token, which a script posting the form directly doesn't have.
 *
 * The site key is public. The secret is the Worker secret TURNSTILE_SECRET_KEY; without it (local development,
 * staging) the check is skipped, so those keep working.
 */
export { TURNSTILE_FIELD, VERIFY_MESSAGE } from "./turnstile-keys";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileResult = "ok" | "skipped" | "missing" | "failed" | "unavailable";

/** Checks a token with Cloudflare. "unavailable" means siteverify couldn't be reached: the caller says "try again". */
export async function verifyTurnstile(token: unknown, ip: string | null, options: { secret?: string; fetcher?: typeof fetch } = {}): Promise<TurnstileResult> {
  const secret = options.secret ?? process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return "skipped";
  if (typeof token !== "string" || !token || token.length > 2048) return "missing";
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const response = await (options.fetcher ?? fetch)(SITEVERIFY, { method: "POST", body: form, signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return "unavailable";
    const body = await response.json() as { success?: boolean };
    return body.success === true ? "ok" : "failed";
  } catch {
    return "unavailable";
  }
}

/** True when the sign-up may go ahead; logs every refusal ("Email sign-up blocked: turnstile") so it can be counted. */
export async function signupVerified(request: Request, token: unknown, route: string, fetcher?: typeof fetch): Promise<TurnstileResult> {
  const result = await verifyTurnstile(token, request.headers.get("CF-Connecting-IP"), { fetcher });
  if (result !== "ok" && result !== "skipped") console.warn("Email sign-up blocked: turnstile", { route, result });
  return result;
}
