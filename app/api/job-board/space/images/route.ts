import { ApplicationError } from "@/lib/job-board/applications";
import { listSpaceUploads } from "@/lib/job-board/space-media";
import { spaceRoute } from "../handle";

export const GET = (request: Request) => spaceRoute(request, async ({ db, userId }) => ({ uploads: await listSpaceUploads(db, userId) }));

/**
 * New image uploads are paused (December 2026): creators show work through links instead. Images uploaded before
 * keep working and can still be deleted. uploadSpaceImage in lib/job-board/space-media.ts is kept for when they return.
 */
export const POST = (request: Request) => spaceRoute(request, async () => {
  throw new ApplicationError("Image uploads are paused for now.", 410);
});
