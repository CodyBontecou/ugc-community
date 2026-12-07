import { getCloudflareContext } from "@opennextjs/cloudflare";
import { boardBindings } from "@/lib/job-board/bindings";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { collabMailer, errorResponse, siteOrigin } from "@/lib/job-board/community-http";
import { decide } from "@/lib/job-board/collabs";

/** The brand's answer from the link in their email: { token, decision, testimonial, name, role, showCompany }. No account. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const { env } = await getCloudflareContext({ async: true });
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (env.PUBLIC_API_RATE_LIMITER && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `collab-decide:${ip}` })).success) {
      return Response.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 });
    }
    const body = await readBody(request, 4_000) as { token?: unknown };
    const result = await decide((await boardBindings()).JOB_BOARD, String(body?.token ?? ""), body, { send: collabMailer, origin: siteOrigin() });
    return Response.json(result);
  } catch (error) { return errorResponse(error, "Could not save your answer"); }
}
