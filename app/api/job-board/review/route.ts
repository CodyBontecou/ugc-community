import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { reviewSchema } from "@/lib/job-board/review-schema";
import { reviewJob } from "@/lib/job-board/store";
import { refundRejectedFeatured } from "@/lib/job-board/featured";
import { refundUnusableUpgrades } from "@/lib/job-board/upgrades";
import { resolveJobReports } from "@/lib/job-board/job-reports";
import { ClarifyError, sendPendingClarifications } from "@/lib/job-board/clarifications";
import { sendEmail } from "@/lib/email/transport";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { withdrawCompanyLogo } from "@/lib/job-board/company-logos";
import { deleteJobMedia } from "@/lib/job-board/example-videos";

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
    const { removedLogo, removedVideoFiles } = await reviewJob(JOB_BOARD, { ...result.data, actor: `admin:${admin.user.id}` });
    if (result.data.action === "clarify") {
      // The questions are saved; the brand is emailed now, and the 10-minute cron retries if this fails.
      await sendPendingClarifications(JOB_BOARD, message => sendEmail(message), { replyTo: process.env.CLARIFICATION_REPLY_TO, appUrl: process.env.NEXT_PUBLIC_APP_URL })
        .catch(error => console.error("Clarification email failed; the cron sweep will retry", error));
      return Response.json({ success: true });
    }
    // A removed logo comes off every listing and stops being served: it was judged wrong for the brand or the site.
    if (removedLogo) await withdrawCompanyLogo(JOB_BOARD, await spaceMediaBucket(), removedLogo);
    if (removedVideoFiles.length) await deleteJobMedia(await spaceMediaBucket(), removedVideoFiles).catch(error => console.error("Deleting example video thumbnails failed", error));
    // A review settles the listing's open reports: publishing it again dismisses them, rejecting or closing acts on them.
    await resolveJobReports(JOB_BOARD, result.data.id, result.data.action === "publish" ? "dismissed" : "actioned");
    // A rejected listing, or one closed before it was ever published, gets its payments back right away; the cron sweep retries failures.
    if (result.data.action !== "publish" && process.env.STRIPE_SECRET_KEY) {
      try {
        await refundRejectedFeatured(JOB_BOARD, process.env.STRIPE_SECRET_KEY, undefined, result.data.id);
        await refundUnusableUpgrades(JOB_BOARD, process.env.STRIPE_SECRET_KEY, undefined, result.data.id);
      }
      catch (error) { console.error("Listing refund failed; the cron sweep will retry", error); }
    }
    return Response.json({ success: true });
  }
  catch (error) {
    const message = error instanceof Error ? error.message : "Review failed";
    if (error instanceof ClarifyError) return Response.json({ error: message }, { status: 409 });
    const known = /^(Listing |Confirm |Closing |Cash |Direct |Full |Campaign |External )/.test(message);
    return Response.json({ error: known ? message : "Could not save review; reload and retry" }, { status: known ? 409 : 503 });
  }
}
