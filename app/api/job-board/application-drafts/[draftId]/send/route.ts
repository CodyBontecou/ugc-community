import { recordOutcome } from "@/lib/analytics/server";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { completeDraft } from "@/lib/job-board/application-drafts";
import { sendApplicationEmail } from "@/lib/job-board/application-email";
import { emailCalendar } from "@/lib/job-board/availability-links";
import { applicationExtras } from "@/lib/job-board/application-extras";
import { subscribeApplicant } from "@/lib/email-list/apply-opt-in";

/**
 * Where the confirm link's sign-in lands: send the claimed draft as the signed-in creator, then show the apply page,
 * which shows what happened (sent, closed, daily limit, retry). Only the owner of a draft whose link was used can
 * send it, so a link to this URL alone does nothing.
 */
export async function GET(request: Request, context: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await context.params;
  const db = (await boardBindings()).JOB_BOARD;
  const row = /^[a-zA-Z0-9-]{1,100}$/.test(draftId) ? await db.prepare("SELECT job_id FROM board_application_drafts WHERE id=?").bind(draftId).first<{ job_id: string }>() : null;
  const back = new Response(null, { status: 303, headers: { Location: row ? `/jobs/${row.job_id}/apply` : "/jobs" } });
  if (!row) return back;
  try {
    const user = await applicantSession();
    const send: typeof sendApplicationEmail = async (application, profile) => sendApplicationEmail(application, profile, await emailCalendar(db, user.id), await applicationExtras(db, user.id));
    const { application, savedProfile, draft } = await completeDraft(db, user, draftId, send);
    if (savedProfile) await recordOutcome(request, "profile_saved", "/jobs/:id/apply", {});
    if (application.status === "sent") {
      await recordOutcome(request, "application_confirmed", "/jobs/:id/apply", { jobId: row.job_id }, draftId);
      await recordOutcome(request, "application_sent", "/jobs/:id/apply", { jobId: row.job_id }, application.id);
      // Ticked "Email me new jobs every Monday" when writing it; the confirm link verified the address.
      if (draft.jobs_email) await subscribeApplicant(request, db, user);
    }
  } catch (error) {
    console.warn("Application draft not sent", error instanceof Error ? error.message : error);
  }
  return back;
}
