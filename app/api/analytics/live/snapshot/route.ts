import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { readLiveSnapshot } from "@/lib/analytics/live-view";

/** The admin Live tab's snapshot (the same one `pnpm live` shows in Rex). Admin-only: it holds sign-up emails. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie" };
  if (!await boardAdmin()) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try { return Response.json(await readLiveSnapshot(await analyticsDatabase()), { headers }); }
  catch { return Response.json({ error: "Live view unavailable" }, { status: 503, headers }); }
}
