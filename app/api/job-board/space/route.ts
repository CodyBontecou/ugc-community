import { readBody } from "@/lib/job-board/http";
import { deleteCreatorSpace, getCreatorSpace, saveCreatorSpace } from "@/lib/job-board/spaces";
import { listSpaceUploads } from "@/lib/job-board/space-media";
import { spaceRoute } from "./handle";

export const GET = (request: Request) => spaceRoute(request, async ({ db, userId }) =>
  ({ space: await getCreatorSpace(db, userId), uploads: await listSpaceUploads(db, userId) }));
export const PUT = (request: Request) => spaceRoute(request, async ({ db, bucket, userId }) =>
  saveCreatorSpace(db, await bucket(), userId, await readBody(request, 300_000)));
export const DELETE = (request: Request) => spaceRoute(request, async ({ db, bucket, userId }) => {
  await deleteCreatorSpace(db, await bucket(), userId);
  return { space: null, uploads: [] };
});
