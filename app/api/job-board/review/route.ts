import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { reviewSchema } from "@/lib/job-board/review-schema";
import { reviewJob } from "@/lib/job-board/store";
import { ClarifyError } from "@/lib/job-board/clarifications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { finishReview } from "@/lib/job-board/finish-review";
import { reviewErrorResponse } from "@/lib/job-board/review-response";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const admin = await boardAdmin();
  if (!admin) return Response.json({ error: "Admin access required" }, { status: 403 });
  let input: unknown;
  try { input = await readBody(request); } catch { return Response.json({ error: "Invalid or oversized request" }, { status: 400 }); }
  const result = reviewSchema.safeParse(input);
  if (!result.success) return Response.json({ error: "Invalid review fields" }, { status: 400 });
  try {
    const { JOB_BOARD } = await boardBindings();
    const removed = await reviewJob(JOB_BOARD, { ...result.data, actor: `admin:${admin.user.id}` });
    await finishReview(JOB_BOARD, result.data, removed);
    return Response.json({ success: true });
  }
  catch (error) { return reviewErrorResponse(error, ClarifyError); }
}
