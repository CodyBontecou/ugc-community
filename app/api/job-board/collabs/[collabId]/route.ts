import { readBody } from "@/lib/job-board/http";
import { creatorRoute } from "@/lib/job-board/community-http";
import { updateCreatorCollab, withdrawRequest } from "@/lib/job-board/collabs";

type Context = { params: Promise<{ collabId: string }> };

/** Show or hide a confirmed job on the profile, and link a portfolio video to it: { shown, portfolioItemId }. */
export async function PATCH(request: Request, { params }: Context) {
  return creatorRoute(request, "Could not save that", async ({ db, userId }) =>
    ({ collab: await updateCreatorCollab(db, userId, (await params).collabId, await readBody(request, 2_000)) }));
}

/** Withdraw a request the brand hasn't answered. */
export async function DELETE(request: Request, { params }: Context) {
  return creatorRoute(request, "Could not withdraw the request", async ({ db, userId }) => {
    await withdrawRequest(db, userId, (await params).collabId);
    return { ok: true };
  });
}
