import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { servePortfolioMedia } from "@/lib/job-board/portfolio";

/** Thumbnails of linked portfolio videos. Public: they show on public profiles. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return servePortfolioMedia(await spaceMediaBucket(), (await params).file);
}
