import { readBody } from "@/lib/job-board/http";
import { creatorRoute } from "@/lib/job-board/community-http";
import { reorderItems } from "@/lib/job-board/portfolio";

/** Saves the order of the creator's portfolio: { ids: [...] }. */
export async function PUT(request: Request) {
  return creatorRoute(request, "Could not save the order", async ({ db, userId }) => {
    const body = await readBody(request, 8_000) as { ids?: unknown };
    return { items: await reorderItems(db, userId, body?.ids) };
  });
}
