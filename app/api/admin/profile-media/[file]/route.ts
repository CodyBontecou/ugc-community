import { boardAdmin } from "@/lib/job-board/access";
import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { serveStoredProfileImage } from "@/lib/job-board/profile-brand";

/** Admins only: a creator's photo or header even after it was hidden, for the community reports queue. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  if (!await boardAdmin()) return new Response("Admins only", { status: 403 });
  return serveStoredProfileImage(await spaceMediaBucket(), (await params).file, "private, no-store");
}
