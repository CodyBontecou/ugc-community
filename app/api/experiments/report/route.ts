import { analyticsDatabase } from "@/lib/analytics/server";
import { reportTokenOk } from "@/lib/experiments/access";
import { experimentReport } from "@/lib/experiments/report";

// The running experiment's results and recommendation as JSON, for isobot (docs/experiments.md, "isobot").
// Aggregate counts only: no sessions, paths beyond the experiment's page, or anything about a person.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!reportTokenOk(request.headers, process.env.EXPERIMENTS_REPORT_TOKEN)) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  try {
    return Response.json(await experimentReport(await analyticsDatabase()), { headers });
  } catch {
    return Response.json({ error: "results unavailable" }, { status: 503, headers });
  }
}
