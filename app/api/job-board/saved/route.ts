import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { readJsonOrForm, seeOther } from "@/lib/job-board/form-body";
import { sameOrigin } from "@/lib/job-board/http";
import { saveJob, unsaveJob } from "@/lib/job-board/saved";

const JOB_ID = /^[a-zA-Z0-9-]{1,100}$/;

// Save or unsave a job. The Save buttons are plain forms so they work on the static feed: signed-out visitors are
// sent to sign in and come back to the job.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  let body: Awaited<ReturnType<typeof readJsonOrForm>>;
  try { body = await readJsonOrForm(request, 2_000); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const jobId = typeof body.input.jobId === "string" ? body.input.jobId : "";
  if (!JOB_ID.test(jobId)) return Response.json({ error: "Missing job" }, { status: 400 });
  const remove = body.input.action === "remove";
  const back = body.input.return === "saved" ? "/dashboard/saved" : `/jobs/${jobId}`;
  const session = await getServerSession().catch(() => null);
  if (!session) return body.form ? seeOther(request, `/sign-in?callbackUrl=${encodeURIComponent(`/jobs/${jobId}`)}`) : Response.json({ error: "Sign in to save jobs" }, { status: 401 });
  const db = (await boardBindings()).JOB_BOARD;
  if (remove) await unsaveJob(db, session.user.id, jobId);
  else if (!await saveJob(db, session.user.id, jobId)) {
    // Already saved, closed, or the list is full: the job page shows which.
    if (!body.form) return Response.json({ saved: false });
  }
  return body.form ? seeOther(request, back) : Response.json({ saved: !remove });
}
