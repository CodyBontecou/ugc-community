import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { createUpgradeCheckout, isUpgradeKind, upgradeableJob, UpgradeUnavailable } from "@/lib/job-board/upgrades";

// Starts a Stripe Checkout for a paid add-on (highlight or auto-bump) on one of the signed-in user's listings.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to upgrade a listing" }, { status: 401 });
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return Response.json({ error: "Listing upgrades are not available yet" }, { status: 503 });
  let input: unknown;
  try { input = await readBody(request, 4_000); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const body = (typeof input === "object" && input ? input : {}) as { jobId?: unknown; kind?: unknown };
  const jobId = typeof body.jobId === "string" ? body.jobId.slice(0, 100) : "";
  if (!jobId || !isUpgradeKind(body.kind)) return Response.json({ error: "Missing listing or upgrade" }, { status: 400 });
  try {
    const { JOB_BOARD } = await boardBindings();
    const job = await upgradeableJob(JOB_BOARD, jobId, session.user.id, body.kind);
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
    const checkout = await createUpgradeCheckout(secretKey, { job, kind: body.kind, email: session.user.email, origin });
    return Response.json({ url: checkout.url });
  } catch (error) {
    if (error instanceof UpgradeUnavailable) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
    console.error("Upgrade checkout failed", error);
    return Response.json({ error: "Could not start checkout. Please try again." }, { status: 503 });
  }
}
