import { recordOutcome } from "@/lib/analytics/server";
import * as z from "zod";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError, saveStarterProfile, submitApplication } from "@/lib/job-board/applications";
import { sendApplicationEmail } from "@/lib/job-board/application-email";
import { emailCalendar } from "@/lib/job-board/availability-links";
import { applicationExtras } from "@/lib/job-board/application-extras";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { subscribeApplicant } from "@/lib/email-list/apply-opt-in";
export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await applicantSession();
    const db = (await boardBindings()).JOB_BOARD;
    // Looked up only when the email goes out; a calendar that can't be read just leaves the line off.
    const send: typeof sendApplicationEmail = async (application, profile) => sendApplicationEmail(application, profile, await emailCalendar(db, user.id), await applicationExtras(db, user.id));
    const body = await readBody(request, 20_000);
    // A first-time applicant's profile comes with the application; counted apart from /apply-profile saves by path.
    if (await saveStarterProfile(db, user, body)) await recordOutcome(request, "profile_saved", "/jobs/:id/apply", {});
    const application = await submitApplication(db, user, (await context.params).jobId, body, send);
    if (application.status === "sent") {
      await recordOutcome(request, "application_sent", "/jobs/:id/apply", { jobId: (await context.params).jobId }, application.id);
      // Ticked "Email me new jobs every Monday" on the form.
      if ((body as { jobsEmail?: unknown } | null)?.jobsEmail === true) await subscribeApplicant(request, db, user);
    }
    return Response.json({ id: application.id, status: application.status });
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message, retryable: error.retryable }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    return Response.json({ error: "Could not confirm your application. Please try again." }, { status: 503 });
  }
}
