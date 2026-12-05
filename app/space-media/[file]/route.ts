import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { serveSpaceMedia } from "@/lib/job-board/space-media";

/** Images creators uploaded for their space, and video card thumbnails. Public: they show on public profiles. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return serveSpaceMedia(await spaceMediaBucket(), (await params).file);
}
