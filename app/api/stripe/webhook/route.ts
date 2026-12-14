import { boardBindings } from "@/lib/job-board/access";
import { markAddedSpotsRefunded, markFeaturedRefunded, markRenewalRefunded, recordFeaturedPayment, refundFeatured, verifyStripeSignature, type CheckoutSession } from "@/lib/job-board/featured";
import { recordBoostExtras } from "@/lib/job-board/boost";
import { markUpgradeRefunded, recordUpgradePayment, refundUpgrade, UPGRADE_KIND } from "@/lib/job-board/upgrades";

// Stripe webhook. Configure it in the Stripe dashboard for
// checkout.session.completed and checkout.session.async_payment_succeeded.
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET, secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secret || !secretKey) return Response.json({ error: "Not configured" }, { status: 503 });
  const payload = await request.text();
  if (payload.length > 512_000 || !await verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret)) {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }
  const event = JSON.parse(payload) as { type: string; data: { object: CheckoutSession } };
  if (!["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) return Response.json({ received: true });
  const { JOB_BOARD } = await boardBindings();
  if (event.data.object.metadata?.kind === UPGRADE_KIND) {
    // A highlight or auto-bump. A payment the listing can't use is refunded here and only then marked refunded:
    // if Stripe fails, this request errors, Stripe retries the webhook and the cron sweep tries again too.
    const result = await recordUpgradePayment(JOB_BOARD, event.data.object);
    if (result.handled && result.refund) {
      await refundUpgrade(secretKey, result.refund, result.jobId);
      await markUpgradeRefunded(JOB_BOARD, event.data.object.id);
    }
    return Response.json({ received: true });
  }
  const result = await recordFeaturedPayment(JOB_BOARD, event.data.object);
  if (result.handled && result.refund) {
    // Paid for a listing that was rejected, closed, or already featured meanwhile.
    await refundFeatured(secretKey, result.refund, result.jobId);
    if ("added" in result) await markAddedSpotsRefunded(JOB_BOARD, result.added);
    else if ("renewed" in result) await markRenewalRefunded(JOB_BOARD, result.renewed);
    else if (!result.duplicate) await markFeaturedRefunded(JOB_BOARD, result.jobId);
  } else if (result.handled && !("added" in result) && !("renewed" in result) && !result.duplicate) {
    // A Boost also carries a highlight and auto-bump, kept only with its featured part.
    await recordBoostExtras(JOB_BOARD, event.data.object, result.jobId);
  }
  return Response.json({ received: true });
}
