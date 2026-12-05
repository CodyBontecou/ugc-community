import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { liveVisitors } from "@/lib/analytics/live";
export async function GET() {
  const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie" };
  if (!await boardAdmin()) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try { return Response.json(await liveVisitors(await analyticsDatabase()), { headers }); }
  catch { return Response.json({ error: "Analytics unavailable" }, { status: 503, headers }); }
}
