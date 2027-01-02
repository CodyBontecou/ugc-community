import { boardBindings } from "@/lib/job-board/access";
import type { BoardJob } from "@/lib/job-board/model";
import { reviewJob } from "@/lib/job-board/store";
import { ClarifyError } from "@/lib/job-board/clarifications";
import { readBody } from "@/lib/job-board/http";
import { finishReview } from "@/lib/job-board/finish-review";
import { reviewErrorResponse } from "@/lib/job-board/review-response";
import { liveReviewAuthorized, liveReviewInput, liveReviewSchema } from "@/lib/job-board/live-review";

// Approve, reject or ask for changes from the owner's terminal (scripts/live): see lib/job-board/live-review.ts.
// Bearer token only (LIVE_REVIEW_TOKEN); no cookies are read, so a browser can't be made to call it.
export async function POST(request: Request) {
  if (!await liveReviewAuthorized(request, process.env.LIVE_REVIEW_TOKEN)) return Response.json({ error: "Not authorized" }, { status: 401 });
  let input: unknown;
  try { input = await readBody(request); } catch { return Response.json({ error: "Invalid or oversized request" }, { status: 400 }); }
  const result = liveReviewSchema.safeParse(input);
  if (!result.success) return Response.json({ error: "Invalid review" }, { status: 400 });
  try {
    const { JOB_BOARD } = await boardBindings();
    const job = await JOB_BOARD.prepare("SELECT * FROM board_jobs WHERE id=?").bind(result.data.id).first<BoardJob>();
    if (!job) return Response.json({ error: "Listing not found" }, { status: 404 });
    const review = liveReviewInput(job, result.data, "admin:live-terminal");
    const removed = await reviewJob(JOB_BOARD, review);
    await finishReview(JOB_BOARD, review, removed);
    return Response.json({ success: true, status: review.action === "publish" ? "published" : review.action === "reject" ? "rejected" : "needs_changes", campaignKey: review.campaignKey });
  }
  catch (error) { return reviewErrorResponse(error, ClarifyError); }
}
