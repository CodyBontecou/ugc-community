import { readBody } from "@/lib/job-board/http";
import { creatorRoute, portfolioBucket, stream } from "@/lib/job-board/community-http";
import { addLinkItem, listPortfolio, refreshUploads } from "@/lib/job-board/portfolio";

/** GET: the creator's portfolio (checks Stream for unfinished uploads first). POST: add a video link. */
export async function GET(request: Request) {
  return creatorRoute(request, "Could not load your portfolio", async ({ db, userId }) => {
    const config = stream();
    if (config) await refreshUploads(db, config, userId);
    return { items: await listPortfolio(db, userId), uploadsEnabled: Boolean(config) };
  });
}

export async function POST(request: Request) {
  return creatorRoute(request, "Could not add that video", async ({ db, userId }) =>
    ({ item: await addLinkItem(db, await portfolioBucket(), userId, await readBody(request, 8_000)) }));
}
