import { boardBindings } from "@/lib/job-board/access";
import { markFeaturedRefunded, recordFeaturedPayment, refundFeatured, verifyStripeSignature, type CheckoutSession } from "@/lib/job-board/featured";
import { recordUpgradePayment, refundUpgrade, UPGRADE_KIND } from "@/lib/job-board/upgrades";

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
    // A highlight or auto-bump; a payment the listing can't use is stored as refunded, then refunded here.
    const result = await recordUpgradePayment(JOB_BOARD, event.data.object);
    if (result.handled && result.refund) await refundUpgrade(secretKey, result.refund, result.jobId);
    return Response.json({ received: true });
  }
  const result = await recordFeaturedPayment(JOB_BOARD, event.data.object);
  if (result.handled && result.refund) {
    // Paid for a listing that was rejected, closed, or already featured meanwhile.
    await refundFeatured(secretKey, result.refund, result.jobId);
    if (!result.duplicate) await markFeaturedRefunded(JOB_BOARD, result.jobId);
  }
  return Response.json({ received: true });
}
