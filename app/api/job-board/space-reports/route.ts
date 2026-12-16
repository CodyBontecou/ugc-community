import * as z from "zod";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { anonymousReporterKey, reportInputSchema, reportSpace, reportedCreator } from "@/lib/job-board/space-moderation";
import { notifyAdminsOfSpaceReport } from "@/lib/job-board/space-report-email";
import { shadowScore } from "@/lib/job-board/decision-shadow-context";

/** Anyone viewing a creator's space can report it. Signed-in or not; rate-limited by IP and counted once per reporter. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const { env } = await getCloudflareContext({ async: true });
    if (env.PUBLIC_API_RATE_LIMITER && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `space-report:${ip}` })).success) {
      return Response.json({ error: "Too many reports. Try again in a minute." }, { status: 429 });
    }
    const input = reportInputSchema.parse(await readBody(request, 4_000));
    const db = (await boardBindings()).JOB_BOARD;
    const userId = await reportedCreator(db, input);
    if (!userId) throw new ApplicationError("This profile isn’t available", 404);
    const session = await getServerSession().catch(() => null);
    const reporterUserId = session?.user.id ?? null;
    const reporterKey = reporterUserId ? `user:${reporterUserId}` : await anonymousReporterKey(ip, process.env.BETTER_AUTH_SECRET || "ugc-space-reports");
    const result = await reportSpace(db, { userId, reporterKey, reporterUserId, reason: input.reason, details: input.details, page: `${input.source}:${input.id}` });
    if (result.firstReport || result.autoHidden) {
      const profile = await db.prepare("SELECT profile_json FROM board_creator_profiles WHERE user_id=?").bind(userId).first<{ profile_json: string }>();
      let name = "A creator";
      try { name = String(JSON.parse(profile?.profile_json ?? "{}").name || name); } catch { /* keep default */ }
      await notifyAdminsOfSpaceReport({ name, reason: input.reason, details: input.details, autoHidden: result.autoHidden, openReports: result.openReports });
    }
    if (result.firstReport) await shadowScore("space", userId);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    console.error("Space report failed", error);
    return Response.json({ error: "Could not send your report. Please try again." }, { status: 503 });
  }
}
