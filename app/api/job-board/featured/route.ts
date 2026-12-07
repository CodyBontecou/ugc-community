import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { createFeaturedCheckout, currentFeaturedPrice, featurableJob, FeatureUnavailable, FEATURED_DAYS, FEATURED_SPOTS, priceLabel, spotsLeft } from "@/lib/job-board/featured";
import { readBody, sameOrigin } from "@/lib/job-board/http";

// Current price of a featured spot. It changes with demand, so never cache it.
export async function GET() {
  try {
    const { JOB_BOARD } = await boardBindings();
    const price = await currentFeaturedPrice(JOB_BOARD);
    return Response.json({ cents: price.cents, label: priceLabel(price.cents), days: FEATURED_DAYS, activeFeatured: price.activeFeatured, spots: FEATURED_SPOTS, spotsLeft: spotsLeft(price.activeFeatured), available: Boolean(process.env.STRIPE_SECRET_KEY) },
      { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Price unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}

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
    // The price is set here, on the server, and locked into this checkout.
    const { cents, activeFeatured } = await currentFeaturedPrice(JOB_BOARD);
    if (!spotsLeft(activeFeatured)) throw new FeatureUnavailable(`All ${FEATURED_SPOTS} featured spots are taken. One opens when a feature ends.`);
    const checkout = await createFeaturedCheckout(secretKey, { job, email: session.user.email, origin, priceCents: cents });
    return Response.json({ url: checkout.url, cents });
  } catch (error) {
    if (error instanceof FeatureUnavailable) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
    console.error("Featured checkout failed", error);
    return Response.json({ error: "Could not start checkout. Please try again." }, { status: 503 });
  }
}
