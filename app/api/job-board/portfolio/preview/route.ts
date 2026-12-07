import { readBody } from "@/lib/job-board/http";
import { creatorRoute } from "@/lib/job-board/community-http";
import { previewLink } from "@/lib/job-board/portfolio";

/** The title and platform of a pasted link, before it is saved. */
export async function POST(request: Request) {
  return creatorRoute(request, "Could not read that link", async () => {
    const body = await readBody(request, 4_000) as { url?: unknown };
    return { preview: typeof body?.url === "string" ? await previewLink(body.url) : null };
  });
}
