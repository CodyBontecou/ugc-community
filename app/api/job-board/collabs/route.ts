import { readBody } from "@/lib/job-board/http";
import { collabMailer, creatorRoute, siteOrigin } from "@/lib/job-board/community-http";
import { listCreatorCollabs, requestConfirmation } from "@/lib/job-board/collabs";

/** GET: the creator's verification requests. POST { applicationId, note }: ask the brand to confirm the hire. */
export async function GET(request: Request) {
  return creatorRoute(request, "Could not load verified work", async ({ db, userId }) => ({ collabs: await listCreatorCollabs(db, userId) }));
}

export async function POST(request: Request) {
  return creatorRoute(request, "Could not send the request", async ({ db, userId, email }) => {
    const body = await readBody(request, 4_000) as { applicationId?: unknown };
    return { collab: await requestConfirmation(db, { id: userId, email }, String(body?.applicationId ?? ""), body, { send: collabMailer, origin: siteOrigin() }) };
  });
}
