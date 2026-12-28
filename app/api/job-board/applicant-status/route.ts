import { recordOutcome } from "@/lib/analytics/server";
import { boardBindings } from "@/lib/job-board/access";
import { isEmailStatus } from "@/lib/job-board/applicant-inbox-terms";
import { labelFromEmail } from "@/lib/job-board/applicant-status-links";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";

// The buttons on /applicant-status, where the application email's Shortlist / Not a fit / Hired links land. The signed
// token authorises them, so no sign-in. Nothing is sent to the creator.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let input: Record<string, unknown>;
  try { ({ input } = await readJsonOrForm(request)); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const token = typeof input.token === "string" ? input.token : "", status = input.status;
  const page = (query = "") => seeOther(request, `/applicant-status?token=${encodeURIComponent(token)}${query}`);
  if (!isEmailStatus(status)) return page();
  try {
    const result = await labelFromEmail((await boardBindings()).JOB_BOARD, process.env.BETTER_AUTH_SECRET || "", token, status);
    if (!result) return page();
    await recordOutcome(request, "applicant_status_set", "/applicant-status", { jobId: result.jobId, applicantStatus: result.status });
    return page(`&done=${status}`);
  } catch (error) {
    console.error("Setting applicant status from email failed", error);
    return page(`&status=${status}&error=1`);
  }
}
