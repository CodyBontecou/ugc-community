import { ApplicationError } from "@/lib/job-board/applications";
import { MEDIA_LIMITS, listSpaceUploads, uploadSpaceImage } from "@/lib/job-board/space-media";
import { spaceRoute } from "../handle";

export const GET = (request: Request) => spaceRoute(request, async ({ db, userId }) => ({ uploads: await listSpaceUploads(db, userId) }));

/** One image per request, as multipart form data in the field "file". */
export const POST = (request: Request) => spaceRoute(request, async ({ db, bucket, userId }) => {
  if (Number(request.headers.get("content-length") ?? 0) > MEDIA_LIMITS.maxUploadBytes + 64_000) throw new ApplicationError(`Images can be up to ${MEDIA_LIMITS.maxUploadBytes / 1024 / 1024} MB`, 413);
  const file = (await request.formData()).get("file");
  if (!file || typeof file === "string") throw new ApplicationError("Choose an image to upload");
  const upload = await uploadSpaceImage(db, await bucket(), userId, { name: file.name || "image", bytes: new Uint8Array(await file.arrayBuffer()) });
  return { upload, uploads: await listSpaceUploads(db, userId) };
});
