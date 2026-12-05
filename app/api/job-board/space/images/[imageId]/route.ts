import { deleteSpaceUpload, listSpaceUploads } from "@/lib/job-board/space-media";
import { spaceRoute } from "../../handle";

export async function DELETE(request: Request, { params }: { params: Promise<{ imageId: string }> }) {
  const { imageId } = await params;
  return spaceRoute(request, async ({ db, bucket, userId }) => {
    await deleteSpaceUpload(db, await bucket(), userId, imageId);
    return { uploads: await listSpaceUploads(db, userId) };
  });
}
