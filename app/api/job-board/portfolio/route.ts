import { readBody } from "@/lib/job-board/http";
import { creatorRoute, portfolioBucket } from "@/lib/job-board/community-http";
import { addLinkItem, listPortfolio } from "@/lib/job-board/portfolio";

/** GET: the creator's portfolio. POST: add a video link. */
export async function GET(request: Request) {
  return creatorRoute(request, "Could not load your portfolio", async ({ db, userId }) => ({ items: await listPortfolio(db, userId) }));
}

export async function POST(request: Request) {
  return creatorRoute(request, "Could not add that video", async ({ db, userId }) =>
    ({ item: await addLinkItem(db, await portfolioBucket(), userId, await readBody(request, 8_000)) }));
}
