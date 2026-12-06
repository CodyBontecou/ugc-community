import { readBody } from "@/lib/job-board/http";
import { creatorRoute, stream } from "@/lib/job-board/community-http";
import { finishUpload, startUpload } from "@/lib/job-board/portfolio";

/**
 * POST: start an upload (checks limits, returns a one-time Cloudflare Stream upload URL the browser sends the file to).
 * PUT { id }: the browser finished sending the file.
 */
export async function POST(request: Request) {
  return creatorRoute(request, "Could not start the upload", async ({ db, userId }) => startUpload(db, stream(), userId, await readBody(request, 8_000)));
}

export async function PUT(request: Request) {
  return creatorRoute(request, "Could not finish the upload", async ({ db, userId }) => {
    const body = await readBody(request, 2_000) as { id?: unknown };
    return { item: await finishUpload(db, stream(), userId, String(body?.id ?? "")) };
  });
}
