import { getServerSession } from "@/lib/auth/session";
import { recordOutcome } from "@/lib/analytics/server";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicantInboxError, setApplicantStatus } from "@/lib/job-board/applicant-inbox";
import { readBody, sameOrigin } from "@/lib/job-board/http";

// The listing's poster labels one of its applications (docs/job-board.md, "Applicant inbox"). Nothing is sent to the creator.
export async function POST(request: Request, { params }: { params: Promise<{ applicationId: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to sort applicants" }, { status: 401 });
  let input: unknown;
  try { input = await readBody(request, 1_000); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const status = typeof input === "object" && input && "status" in input ? input.status : null;
  try {
    const { JOB_BOARD } = await boardBindings();
    const result = await setApplicantStatus(JOB_BOARD, session.user.id, (await params).applicationId.slice(0, 100), status);
    await recordOutcome(request, "applicant_status_set", "/dashboard/postings/:id/applicants", { jobId: result.jobId, applicantStatus: result.status });
    return Response.json(result);
  } catch (error) {
    if (error instanceof ApplicantInboxError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Setting applicant status failed", error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 503 });
  }
}
