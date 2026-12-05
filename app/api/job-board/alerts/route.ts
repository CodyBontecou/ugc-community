import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerSession } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/transport";
import { boardBindings } from "@/lib/job-board/access";
import { alertInputSchema, alertToken, confirmationEmail, createAlert, markConfirmationSent } from "@/lib/job-board/alerts";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";

// Saves a job alert from the feed's "Email me new jobs" form. Anyone can ask; nothing is sent until the address is
// confirmed. Plain form posts get a redirect to /alerts, JSON requests get JSON.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let body: Awaited<ReturnType<typeof readJsonOrForm>>;
  try { body = await readJsonOrForm(request); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const reply = (status: "check-email" | "active" | "invalid" | "busy", httpStatus = 200, error?: string) => body.form
    ? seeOther(request, `/alerts?status=${status}`)
    : Response.json(error ? { error } : { status }, { status: httpStatus });
  const parsed = alertInputSchema.safeParse(body.input);
  if (!parsed.success) return reply("invalid", 400, parsed.error.issues[0]?.message || "Check the alert details");
  try {
    const { env } = await getCloudflareContext({ async: true });
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (env.PUBLIC_API_RATE_LIMITER && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `job-alert:${ip}` })).success) return reply("busy", 429, "Too many requests. Try again in a minute.");
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
    const session = await getServerSession().catch(() => null);
    const db = (await boardBindings()).JOB_BOARD;
    const result = await createAlert(db, parsed.data, session ? { userId: session.user.id, email: session.user.email } : null);
    if (result.status === "active") return reply("active");
    if (result.status === "confirm") {
      await sendEmail({ to: result.alert.email, ...confirmationEmail(result.alert, await alertToken(secret, result.alert.id)) });
      await markConfirmationSent(db, result.alert.id);
    }
    // "limited" looks the same from outside, so the form can't be used to learn which addresses have alerts.
    return reply("check-email");
  } catch (error) {
    console.error("Job alert signup failed", error instanceof Error ? error.message : "unknown");
    return reply("busy", 503, "Could not save your alert. Please try again.");
  }
}
