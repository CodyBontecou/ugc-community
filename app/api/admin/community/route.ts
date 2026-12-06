import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { collabMailer, errorResponse } from "@/lib/job-board/community-http";
import { actOnCommunityReport } from "@/lib/job-board/community-reports";

/** Admin decision on a reported portfolio video, testimonial or confirmation request. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await boardAdmin();
  if (!session) return Response.json({ error: "Admins only" }, { status: 403 });
  try {
    await actOnCommunityReport((await boardBindings()).JOB_BOARD, await readBody(request, 4_000), session.user.email, { send: collabMailer });
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error, "Could not save that decision"); }
}
