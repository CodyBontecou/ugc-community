import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { createFeaturedCheckout, featurableJob, FeatureUnavailable } from "@/lib/job-board/featured";
import { readBody, sameOrigin } from "@/lib/job-board/http";

// Starts a Stripe Checkout for the featured-listing upgrade on one of the
// signed-in user's own direct listings.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to feature a listing" }, { status: 401 });
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return Response.json({ error: "Featured listings are not available yet" }, { status: 503 });
  let input: unknown;
  try { input = await readBody(request, 4_000); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const jobId = typeof input === "object" && input && "jobId" in input && typeof input.jobId === "string" ? input.jobId.slice(0, 100) : "";
  if (!jobId) return Response.json({ error: "Missing listing" }, { status: 400 });
  try {
    const { JOB_BOARD } = await boardBindings();
    const job = await featurableJob(JOB_BOARD, jobId, session.user.id);
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    const checkout = await createFeaturedCheckout(secretKey, { job, email: session.user.email, origin });
    return Response.json({ url: checkout.url });
  } catch (error) {
    if (error instanceof FeatureUnavailable) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
    console.error("Featured checkout failed", error);
    return Response.json({ error: "Could not start checkout. Please try again." }, { status: 503 });
  }
}
