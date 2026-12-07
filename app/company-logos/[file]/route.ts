import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { serveCompanyLogo } from "@/lib/job-board/company-logos";

/** Logos brands added to their listings. Public: they show on job pages, the feed and company pages. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return serveCompanyLogo(await spaceMediaBucket(), (await params).file);
}
