import { readBody } from "@/lib/job-board/http";
import { creatorRoute } from "@/lib/job-board/community-http";
import { saveCreatorRates } from "@/lib/job-board/profiles";

/** Saves the creator's starting rates and who sees them: { rates, visibility }. */
export async function PUT(request: Request) {
  return creatorRoute(request, "Could not save your rates", async ({ db, userId }) => saveCreatorRates(db, userId, await readBody(request, 4_000)));
}
