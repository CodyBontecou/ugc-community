import { seeOther } from "@/lib/email-list/http";
import { boardBindings } from "@/lib/job-board/access";
import { finishReview } from "@/lib/job-board/finish-review";
import { releaseHeldApprovals } from "@/lib/job-board/held-approvals";
import { confirmLink } from "@/lib/job-board/listing-emails";

/**
 * The button on /email/confirm-listing-email. The signed token is the permission, so no sign-in and no origin check:
 * whoever reads the inbox may not be the person with the account. A GET never confirms anything (link scanners).
 */
export async function POST(request: Request) {
  const token = new URLSearchParams(await request.text().catch(() => "")).get("token");
  const page = (query: string) => seeOther(`/email/confirm-listing-email?token=${encodeURIComponent(token || "")}&${query}`);
  try {
    const db = (await boardBindings()).JOB_BOARD;
    const found = await confirmLink(db, process.env.BETTER_AUTH_SECRET || "", token);
    if (!found) return page("invalid=1");
    await releaseHeldApprovals(db, found.userId, finishReview).catch(error => console.error("Releasing held approvals failed", error));
    return page("done=1");
  } catch { return page("error=1"); }
}
