import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { normalizeEmail, subscribe } from "@/lib/email-list/store";
import { accountOf, listOf, recordSignup, sendConfirmation, sourceOf } from "@/lib/email-list/http";
import { signupFromHostingNetwork } from "@/lib/email-list/abuse";
import { signupVerified, TURNSTILE_FIELD, VERIFY_MESSAGE } from "@/lib/email-list/turnstile";

/**
 * Sign-up for an email list. Takes JSON from the enhanced form, or a plain form post when scripts haven't loaded
 * (the public feed is static HTML), which then lands on /email/check-inbox.
 *
 * A visitor who isn't signed in always sees "check your inbox": the answer never says whether an address is
 * already on the list. A signed-in account using its own verified address is turned on without confirmation.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const isForm = (request.headers.get("content-type") || "").includes("application/x-www-form-urlencoded");
  let body: Record<string, unknown>;
  try { body = isForm ? Object.fromEntries(new URLSearchParams(await request.text())) : await readBody(request, 4_000) as Record<string, unknown>; }
  catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const reply = (state: "check-inbox" | "subscribed" | "already", status = 200) => isForm
    ? seeOther(`/email/check-inbox${state === "check-inbox" ? "" : `?state=${state}`}`)
    : Response.json({ state }, { status });
  // Bots fill every field; people never see this one.
  if (typeof body.website === "string" && body.website) return reply("check-inbox");
  // Servers don't sign up for job emails: scripts posting strangers' addresses do (lib/email-list/abuse.ts).
  if (await signupFromHostingNetwork("subscribe")) return reply("check-inbox");
  const account = await accountOf();
  // Visitors who aren't signed in need a Turnstile token (lib/email-list/turnstile.ts). The form only gets one with
  // scripts, so a plain form post lands on a page that says so.
  if (!account) {
    const check = await signupVerified(request, body[TURNSTILE_FIELD], "subscribe");
    if (check === "unavailable") return isForm ? seeOther("/email/check-inbox?state=error") : Response.json({ error: "We couldn’t add you just now. Try again in a moment." }, { status: 503 });
    if (check !== "ok" && check !== "skipped") return isForm ? seeOther("/email/check-inbox?state=verify") : Response.json({ error: VERIFY_MESSAGE }, { status: 403 });
  }
  const email = normalizeEmail(body.email ?? (body.useAccount ? account?.email : undefined));
  if (!email) {
    if (isForm) return seeOther("/email/check-inbox?state=invalid");
    return Response.json({ error: "Enter a full email address, like name@example.com." }, { status: 400 });
  }
  const list = listOf(body.list), source = sourceOf(body.source);
  try {
    const db = (await boardBindings()).JOB_BOARD;
    const result = await subscribe(db, { email, list, source, account });
    await sendConfirmation(request, result);
    await recordSignup(request, result, source);
    const own = Boolean(account?.emailVerified && normalizeEmail(account.email) === email);
    if (own && result.kind === "subscribed") return reply("subscribed");
    if (own && result.kind === "already") return reply("already");
    return reply("check-inbox");
  } catch (error) {
    console.error("Email sign-up failed", { list, source, error: error instanceof Error ? error.name : "unknown" });
    if (isForm) return seeOther("/email/check-inbox?state=error");
    return Response.json({ error: "We couldn’t add you just now. Try again in a moment." }, { status: 503 });
  }
}
