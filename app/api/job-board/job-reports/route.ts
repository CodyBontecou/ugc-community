import * as z from "zod";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { jobReportSchema, reportJob } from "@/lib/job-board/job-reports";
import { notifyAdminsOfJobReport } from "@/lib/job-board/job-report-email";
import { anonymousReporterKey } from "@/lib/job-board/space-moderation";

/** Anyone reading a live listing can report it. Rate-limited by IP and counted once per reporter. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const { env } = await getCloudflareContext({ async: true });
    if (env.PUBLIC_API_RATE_LIMITER && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `job-report:${ip}` })).success) {
      return Response.json({ error: "Too many reports. Try again in a minute." }, { status: 429 });
    }
    const input = jobReportSchema.parse(await readBody(request, 4_000));
    const session = await getServerSession().catch(() => null);
    const reporterUserId = session?.user.id ?? null;
    const reporterKey = reporterUserId ? `user:${reporterUserId}` : await anonymousReporterKey(ip, process.env.BETTER_AUTH_SECRET || "ugc-job-reports");
    const result = await reportJob((await boardBindings()).JOB_BOARD, { ...input, reporterKey, reporterUserId });
    if (result.firstReport || result.paused || (result.reachedThreshold && result.paid)) {
      await notifyAdminsOfJobReport({ ...result.job, reason: input.reason, details: input.details, paused: result.paused, paidKeptLive: result.reachedThreshold && result.paid, openReports: result.openReports });
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    console.error("Job report failed", error);
    return Response.json({ error: "Could not send your report. Please try again." }, { status: 503 });
  }
}
