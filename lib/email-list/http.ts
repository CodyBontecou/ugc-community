import { getServerSession } from "@/lib/auth/session";
import { recordOutcome } from "@/lib/analytics/server";
import { sendEmail } from "@/lib/email/transport";
import { confirmationEmail, LIST_SENDER } from "./emails";
import { EMAIL_LISTS, EMAIL_SOURCES, releaseConfirmation, type EmailList, type EmailSource, type SubscribeResult } from "./store";
import { boardBindings } from "@/lib/job-board/bindings";

/** The public origin for links in emails: the configured app URL, since Next may see an internal host. */
export function siteOrigin(request: Request) {
  for (const value of [process.env.NEXT_PUBLIC_APP_URL, process.env.BETTER_AUTH_URL]) {
    if (value) { try { return new URL(value).origin; } catch { /* Ignore invalid configuration. */ } }
  }
  return new URL(request.url).origin;
}
/** A relative 303, so the browser stays on the host it used (Next may see an internal one). */
export function seeOther(path: string) {
  return new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
export const listOf = (value: unknown): EmailList => EMAIL_LISTS.includes(value as EmailList) ? value as EmailList : "jobs";
export const sourceOf = (value: unknown): EmailSource => EMAIL_SOURCES.includes(value as EmailSource) ? value as EmailSource : "feed";

export async function accountOf() {
  try {
    const session = await getServerSession();
    return session ? { id: session.user.id, email: session.user.email, emailVerified: Boolean(session.user.emailVerified) } : null;
  } catch { return null; }
}

/** Sends the confirmation email for a new or repeated double opt-in. Throws if the provider refuses it. */
export async function sendConfirmation(request: Request, result: SubscribeResult) {
  if (result.kind !== "pending") return;
  const confirmUrl = `${siteOrigin(request)}/api/email/confirm?token=${encodeURIComponent(result.confirmToken)}`;
  try {
    await sendEmail({ to: result.subscriber.email, from: LIST_SENDER, ...confirmationEmail(result.subscriber.list, confirmUrl) });
  } catch (error) {
    // Not sent, so it shouldn't count against the address's limit; the person can try again right away.
    await releaseConfirmation((await boardBindings()).JOB_BOARD, result.subscriber.id).catch(() => {});
    throw error;
  }
}

export async function recordSignup(request: Request, result: SubscribeResult, source: EmailSource) {
  if (result.kind === "pending" || result.kind === "subscribed") await recordOutcome(request, "email_subscribed", "/", { placement: source });
}
