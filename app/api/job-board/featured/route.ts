import { getServerSession } from "@/lib/auth/session";
import { recordOutcome } from "@/lib/analytics/server";
import { analyticsPath } from "@/lib/analytics/model";
import { boardBindings } from "@/lib/job-board/access";
import { createFeaturedCheckout, featuredQuote, featurableJob, FeatureUnavailable, inboxOffer, renewableJob, renewalQuote, FEATURED_DAYS, FEATURED_SPOTS, priceLabel, spotsLeft } from "@/lib/job-board/featured";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { featuredLift } from "@/lib/job-board/featured-lift";
import { BOOST_EXTRAS_CENTS, BOOST_SAVING_CENTS, boostPriceCents } from "@/lib/job-board/boost-terms";

// Current price of a feature, and of each one after it (`each`: one per place left at the top of the feed). It
// changes with demand, so never cache it. `?renew=<jobId>` instead quotes renewing the signed-in owner's featured listing.
export async function GET(request: Request) {
  const renewId = new URL(request.url).searchParams.get("renew")?.slice(0, 100);
  if (renewId) return renewalPrice(renewId);
  try {
    const { JOB_BOARD } = await boardBindings();
    const [quote, lift] = await Promise.all([featuredQuote(JOB_BOARD, FEATURED_SPOTS), featuredLift(JOB_BOARD)]);
    const left = spotsLeft(quote.activeFeatured), cents = quote.each[0];
    return Response.json({ cents, label: priceLabel(cents), each: quote.each.slice(0, left), days: FEATURED_DAYS, activeFeatured: quote.activeFeatured, spots: FEATURED_SPOTS, spotsLeft: left, boostExtrasCents: BOOST_EXTRAS_CENTS, boostSavingCents: BOOST_SAVING_CENTS, lift, available: Boolean(process.env.STRIPE_SECRET_KEY) },
      { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ error: "Price unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } }); }
}

async function renewalPrice(jobId: string) {
  const headers = { "Cache-Control": "no-store" };
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to renew" }, { status: 401, headers });
  try {
    const { JOB_BOARD } = await boardBindings();
    const job = await renewableJob(JOB_BOARD, jobId, session.user.id);
    const quote = await renewalQuote(JOB_BOARD, job);
    return Response.json({ ...quote, label: priceLabel(quote.cents), days: FEATURED_DAYS, featuredUntil: job.featured_until, inboxEmail: inboxOffer(job), available: Boolean(process.env.STRIPE_SECRET_KEY) }, { headers });
  } catch (error) {
    if (error instanceof FeatureUnavailable) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409, headers });
    return Response.json({ error: "Price unavailable" }, { status: 503, headers });
  }
}

/** Renewing: the listing's locked or current price, charged as one more FEATURED_DAYS from where its feature ends. */
async function startRenewal(request: Request, secretKey: string, jobId: string, user: { id: string; email: string }, inbox: boolean) {
  const { JOB_BOARD } = await boardBindings();
  const job = await renewableJob(JOB_BOARD, jobId, user.id);
  const quote = await renewalQuote(JOB_BOARD, job);
  if (!quote.spotFree) throw new FeatureUnavailable(`All ${FEATURED_SPOTS} featured places are taken. One opens when a feature ends.`);
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const checkout = await createFeaturedCheckout(secretKey, { job, email: user.email, origin, priceCents: quote.cents, mode: "renew", inbox });
  let from: string | null = null;
  try { from = analyticsPath(new URL(request.headers.get("Referer") || "").pathname); } catch {}
  await recordOutcome(request, "featured_checkout", from || "/dashboard/postings", { jobId, boost: false, renew: true, inbox: inbox && Boolean(inboxOffer(job)) });
  return Response.json({ url: checkout.url, cents: quote.cents, renew: true });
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
  // One feature pins one listing (owner decision 2026-12-09): extra spots were rail cards, and the rails are gone.
  if (typeof input === "object" && input && "mode" in input && input.mode === "add") return Response.json({ error: "Extra featured spots are no longer sold. A featured listing is pinned at the top of the feed." }, { status: 410 });
  // Switch a link-only listing to quick apply when it's paid (ticked by default in the offer; createFeaturedCheckout checks the listing).
  const inbox = typeof input === "object" && input !== null && "inbox" in input && input.inbox === true;
  if (typeof input === "object" && input && "mode" in input && input.mode === "renew") {
    try { return await startRenewal(request, secretKey, jobId, session.user, inbox); } catch (error) {
      if (error instanceof FeatureUnavailable) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
      console.error("Featured renewal checkout failed", error);
      return Response.json({ error: "Could not start checkout. Please try again." }, { status: 503 });
    }
  }
  const mode = "feature" as const, spots = 1;
  // Boost: the feature plus a highlighted row and auto-bump in one payment.
  const boost = typeof input === "object" && input !== null && "boost" in input && input.boost === true;
  // The job form's checkout: back to the form's own page, and never dearer than the price its button showed.
  const returnTo = typeof input === "object" && input !== null && "returnTo" in input && input.returnTo === "post-job" ? "post-job" as const : undefined;
  const maxCents = typeof input === "object" && input !== null && "maxCents" in input && typeof input.maxCents === "number" ? input.maxCents : Infinity;
  try {
    const { JOB_BOARD } = await boardBindings();
    const job = await featurableJob(JOB_BOARD, jobId, session.user.id, undefined, mode);
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    // The price is set here, on the server, and locked into this checkout.
    const { activeFeatured } = await featuredQuote(JOB_BOARD, 1);
    const left = spotsLeft(activeFeatured);
    if (!left) return Response.json({ error: `All ${FEATURED_SPOTS} featured places are taken. One opens when a feature ends.`, full: true }, { status: 409 });
    const { total } = await featuredQuote(JOB_BOARD, spots);
    const cents = boost ? boostPriceCents(total) : total;
    if (cents > maxCents) return Response.json({ error: `The price went up to ${priceLabel(cents)} because another brand was featured.`, cents }, { status: 409 });
    const checkout = await createFeaturedCheckout(secretKey, { job, email: session.user.email, origin, priceCents: cents, spots, mode, boost, featuredCents: total, inbox, returnTo });
    // Counts checkouts opened, paid or not (payments are board_jobs.featured_paid_at). Path = the page with the button.
    let from: string | null = null;
    try { from = analyticsPath(new URL(request.headers.get("Referer") || "").pathname); } catch {}
    await recordOutcome(request, "featured_checkout", from || "/dashboard/postings", { jobId, boost, inbox: inbox && Boolean(inboxOffer(job)) });
    return Response.json({ url: checkout.url, cents, spots, boost });
  } catch (error) {
    if (error instanceof FeatureUnavailable) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
    console.error("Featured checkout failed", error);
    return Response.json({ error: "Could not start checkout. Please try again." }, { status: 503 });
  }
}
