import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/bindings";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { errorResponse } from "@/lib/job-board/community-http";
import { reportCommunityContent } from "@/lib/job-board/community-reports";
import { reasonLabel } from "@/lib/job-board/community-reports-shared";
import { anonymousReporterKey } from "@/lib/job-board/space-moderation";
import { notifyAdminsOfCommunityReport } from "@/lib/job-board/space-report-email";

/** Report a portfolio video, a testimonial, a confirmation request or profile images. Anyone can; counted once per reporter. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const { env } = await getCloudflareContext({ async: true });
    if (env.PUBLIC_API_RATE_LIMITER && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `community-report:${ip}` })).success) {
      return Response.json({ error: "Too many reports. Try again in a minute." }, { status: 429 });
    }
    const session = await getServerSession().catch(() => null);
    const userId = session?.user.id ?? null;
    const key = userId ? `user:${userId}` : await anonymousReporterKey(ip, process.env.BETTER_AUTH_SECRET || "ugc-space-reports");
    const result = await reportCommunityContent((await boardBindings()).JOB_BOARD, await readBody(request, 4_000), { key, userId });
    if (result.firstReport) await notifyAdminsOfCommunityReport({ subject: result.subjectType, reason: reasonLabel(result.subjectType, result.reason) });
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error, "Could not send your report"); }
}
