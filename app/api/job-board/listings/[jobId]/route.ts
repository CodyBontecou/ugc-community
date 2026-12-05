import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { closeListingEarly, extendListing, ListingActionError } from "@/lib/job-board/listing-actions";
import { readBody, sameOrigin } from "@/lib/job-board/http";

// A poster's own changes to a listing after it is live: close it early, or extend its closing date.
export async function POST(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to change your listing" }, { status: 401 });
  const jobId = (await params).jobId.slice(0, 100);
  let input: unknown;
  try { input = await readBody(request, 2_000); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const action = typeof input === "object" && input && "action" in input ? input.action : null;
  if (action !== "close" && action !== "extend") return Response.json({ error: "Unknown action" }, { status: 400 });
  try {
    const { JOB_BOARD } = await boardBindings();
    const result = action === "close" ? await closeListingEarly(JOB_BOARD, jobId, session.user.id) : await extendListing(JOB_BOARD, jobId, session.user.id);
    return Response.json(result);
  } catch (error) {
    if (error instanceof ListingActionError) return Response.json({ error: error.message }, { status: error.message === "Listing not found" ? 404 : 409 });
    console.error("Listing action failed", error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 503 });
  }
}
