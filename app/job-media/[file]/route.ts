import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { serveJobMedia } from "@/lib/job-board/example-videos";

/** Thumbnails of the example videos on job listings. Public: they show on public job pages. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return serveJobMedia(await spaceMediaBucket(), (await params).file);
}
