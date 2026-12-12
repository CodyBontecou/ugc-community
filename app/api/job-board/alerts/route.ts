import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerSession } from "@/lib/auth/session";
import { recordOutcome } from "@/lib/analytics/server";
import { sendEmail } from "@/lib/email/transport";
import { LIST_SENDER } from "@/lib/email-list/emails";
import { accountOf, recordSignup, sendConfirmation } from "@/lib/email-list/http";
import { subscribe } from "@/lib/email-list/store";
import { signupFromHostingNetwork } from "@/lib/email-list/abuse";
import { signupVerified, TURNSTILE_FIELD, VERIFY_MESSAGE } from "@/lib/email-list/turnstile";
import { boardBindings } from "@/lib/job-board/access";
import { alertInputSchema, alertToken, confirmationEmail, createAlert, markConfirmationSent } from "@/lib/job-board/alerts";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";

// Saves a job alert from the feed's sign-up band when a search or filter is on (components/email/email-signup.tsx).
// Anyone can ask; nothing is sent until the address is confirmed. An "alert" with no filters is the Monday jobs
// email, so it goes on that list instead. Plain form posts get a redirect to /alerts; JSON requests (the enhanced
// form, lib/email-list/enhance.ts) get { state }, in the same shape as /api/email/subscribe.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let body: Awaited<ReturnType<typeof readJsonOrForm>>;
  try { body = await readJsonOrForm(request); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const reply = (state: "check-inbox" | "subscribed" | "invalid" | "busy" | "verify", httpStatus = 200, error?: string) => body.form
    ? seeOther(request, `/alerts?status=${{ "check-inbox": "check-email", subscribed: "active", invalid: "invalid", busy: "busy", verify: "verify" }[state]}`)
    : Response.json(error ? { error } : { state }, { status: httpStatus });
  // Bots fill every field; people never see this one.
  if (typeof body.input.website === "string" && body.input.website) return reply("check-inbox");
  // Same as /api/email/subscribe: no confirmation emails for sign-ups from servers (lib/email-list/abuse.ts).
  if (await signupFromHostingNetwork("alerts")) return reply("check-inbox");
  // Same Turnstile check as /api/email/subscribe for visitors who aren't signed in (lib/email-list/turnstile.ts).
  if (!(await accountOf())) {
    const check = await signupVerified(request, body.input[TURNSTILE_FIELD], "alerts");
    if (check === "unavailable") return reply("busy", 503, "Too many requests. Try again in a minute.");
    if (check !== "ok" && check !== "skipped") return reply("verify", 403, VERIFY_MESSAGE);
  }
  const parsed = alertInputSchema.safeParse(body.input);
  if (!parsed.success) return reply("invalid", 400, parsed.error.issues[0]?.message || "Check the alert details");
  try {
    const { env } = await getCloudflareContext({ async: true });
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (env.PUBLIC_API_RATE_LIMITER && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `job-alert:${ip}` })).success) return reply("busy", 429, "Too many requests. Try again in a minute.");
    const db = (await boardBindings()).JOB_BOARD;
    const input = parsed.data;
    if (!input.q && !input.pay && !input.tag && !input.minPay && !input.maxPay) {
      const account = await accountOf();
      const result = await subscribe(db, { email: input.email, list: "jobs", source: "feed", account });
      await sendConfirmation(request, result);
      await recordSignup(request, result, "feed");
      return reply(result.kind === "subscribed" || (result.kind === "already" && account?.emailVerified && account.email.toLowerCase() === input.email) ? "subscribed" : "check-inbox");
    }
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const session = await getServerSession().catch(() => null);
    const result = await createAlert(db, input, session ? { userId: session.user.id, email: session.user.email } : null);
    if (result.status === "confirm") {
      await sendEmail({ to: result.alert.email, from: LIST_SENDER, ...confirmationEmail(result.alert, await alertToken(secret, result.alert.id)) });
      await markConfirmationSent(db, result.alert.id);
    }
    if (result.status !== "limited") await recordOutcome(request, "email_subscribed", "/", { placement: "alert" });
    // "limited" looks the same from outside, so the form can't be used to learn which addresses have alerts.
    return reply(result.status === "active" ? "subscribed" : "check-inbox");
  } catch (error) {
    console.error("Job alert signup failed", error instanceof Error ? error.message : "unknown");
    return reply("busy", 503, "Could not save your alert. Please try again.");
  }
}
