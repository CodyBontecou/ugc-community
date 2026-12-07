import { boardBindings, spaceMediaBucket } from "@/lib/job-board/bindings";
import { serveProfileMedia } from "@/lib/job-board/profile-brand";

/** Creators' profile photos and header images. Public: they show on public profiles and directory cards. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  return serveProfileMedia((await boardBindings()).JOB_BOARD, await spaceMediaBucket(), (await params).file);
}
