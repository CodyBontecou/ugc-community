import { readBody } from "@/lib/job-board/http";
import { creatorRoute, portfolioBucket, stream } from "@/lib/job-board/community-http";
import { deleteItem, updateItem } from "@/lib/job-board/portfolio";

type Context = { params: Promise<{ itemId: string }> };

/** Edit a portfolio item's title, formats, brand or featured flag. */
export async function PATCH(request: Request, { params }: Context) {
  return creatorRoute(request, "Could not save that video", async ({ db, userId }) =>
    ({ item: await updateItem(db, userId, (await params).itemId, await readBody(request, 8_000)) }));
}

export async function DELETE(request: Request, { params }: Context) {
  return creatorRoute(request, "Could not remove that video", async ({ db, userId }) => {
    await deleteItem(db, await portfolioBucket(), stream(), userId, (await params).itemId);
    return { ok: true };
  });
}
