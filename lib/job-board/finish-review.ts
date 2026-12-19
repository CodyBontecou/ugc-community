import type { D1Database } from "@/cloudflare-env";
import { refundRejectedFeatured } from "./featured";
import { refundUnusableUpgrades } from "./upgrades";
import { resolveJobReports } from "./job-reports";
import { sendPendingClarifications } from "./clarifications";
import { sendEmail } from "@/lib/email/transport";
import { spaceMediaBucket } from "./bindings";
import { withdrawCompanyLogo } from "./company-logos";
import { deleteJobMedia } from "./example-videos";

/**
 * What follows a saved review (reviewJob), from the admin page or the terminal (/api/admin/live-review): the brand's
 * clarification email, withdrawn media, settled reports and refunds.
 */
export async function finishReview(db: D1Database, review: { id: string; action: "publish" | "reject" | "close" | "clarify" },
  removed: { removedLogo: string | null; removedVideoFiles: string[] }) {
  if (review.action === "clarify") {
    // The questions are saved; the brand is emailed now, and the 10-minute cron retries if this fails.
    await sendPendingClarifications(db, message => sendEmail(message), { replyTo: process.env.CLARIFICATION_REPLY_TO, appUrl: process.env.NEXT_PUBLIC_APP_URL })
      .catch(error => console.error("Clarification email failed; the cron sweep will retry", error));
    return;
  }
  // A removed logo comes off every listing and stops being served: it was judged wrong for the brand or the site.
  if (removed.removedLogo) await withdrawCompanyLogo(db, await spaceMediaBucket(), removed.removedLogo);
  if (removed.removedVideoFiles.length) await deleteJobMedia(await spaceMediaBucket(), removed.removedVideoFiles).catch(error => console.error("Deleting example video thumbnails failed", error));
  // A review settles the listing's open reports: publishing it again dismisses them, rejecting or closing acts on them.
  await resolveJobReports(db, review.id, review.action === "publish" ? "dismissed" : "actioned");
  // A rejected listing, or one closed before it was ever published, gets its payments back right away; the cron sweep retries failures.
  if (review.action !== "publish" && process.env.STRIPE_SECRET_KEY) {
    try {
      await refundRejectedFeatured(db, process.env.STRIPE_SECRET_KEY, undefined, review.id);
      await refundUnusableUpgrades(db, process.env.STRIPE_SECRET_KEY, undefined, review.id);
    }
    catch (error) { console.error("Listing refund failed; the cron sweep will retry", error); }
  }
}

/** The review error as the reviewer sees it: known refusals word for word, anything else as a retry. */
export function reviewErrorResponse(error: unknown, clarifyError: new (...args: never[]) => Error) {
  const message = error instanceof Error ? error.message : "Review failed";
  if (error instanceof clarifyError) return Response.json({ error: message }, { status: 409 });
  const known = /^(Listing |Confirm |Closing |Cash |Direct |Full |Campaign |External )/.test(message);
  return Response.json({ error: known ? message : "Could not save review; reload and retry" }, { status: known ? 409 : 503 });
}
