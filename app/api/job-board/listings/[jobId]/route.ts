import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { refundRejectedFeatured } from "@/lib/job-board/featured";
import { closeListingEarly, extendListing, ListingActionError, withdrawListing } from "@/lib/job-board/listing-actions";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { refundUnusableUpgrades } from "@/lib/job-board/upgrades";

// A poster's own changes to a listing: withdraw it while it waits for review; once live, close it early or extend its closing date.
export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to change your listing" }, { status: 401 });
  const jobId = (await params).jobId.slice(0, 100);
  let input: unknown;
  try { input = await readBody(request, 2_000); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const action = typeof input === "object" && input && "action" in input ? input.action : null;
  if (action !== "close" && action !== "extend" && action !== "withdraw") return Response.json({ error: "Unknown action" }, { status: 400 });
  try {
    const { JOB_BOARD } = await boardBindings();
    if (action === "withdraw") {
      const result = await withdrawListing(JOB_BOARD, jobId, session.user.id);
      // Paid for but never live: the money goes back now, and the cron sweep retries a refund that fails.
      const secret = process.env.STRIPE_SECRET_KEY;
      if (secret) try {
        await refundRejectedFeatured(JOB_BOARD, secret, undefined, jobId);
        await refundUnusableUpgrades(JOB_BOARD, secret, undefined, jobId);
      } catch (error) { console.error("Refund after withdrawal failed; the cron sweep will retry", error); }
      return Response.json(result);
    }
    const result = action === "close" ? await closeListingEarly(JOB_BOARD, jobId, session.user.id) : await extendListing(JOB_BOARD, jobId, session.user.id);
    return Response.json(result);
  } catch (error) {
    if (error instanceof ListingActionError) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
    console.error("Listing action failed", error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 503 });
  }
}
