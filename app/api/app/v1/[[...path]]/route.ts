import { headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { recordOutcome } from "@/lib/analytics/server";
import { handleAppApi, type AppUser } from "@/lib/app-api/handler";
import { getServerSession } from "@/lib/auth/session";
import { isActiveAccount } from "@/lib/job-board/active-account";

export const dynamic = "force-dynamic";

// Reads for the mobile app (lib/app-api/handler.ts). It signs in with a bearer token, which getServerSession accepts
// like the site's cookie (the bearer plugin in lib/auth/index.ts).
async function handle(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const { success } = await env.PUBLIC_API_RATE_LIMITER.limit({ key: `app:${request.headers.get("CF-Connecting-IP") || "local"}` });
    if (!success) return Response.json({ error: "Too many requests. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": "60" } });
    const session = await getServerSession();
    if (session && !await isActiveAccount(env.JOB_BOARD, session.user.id)) return Response.json({ error: "Your account cannot do this" }, { status: 403 });
    const user: AppUser | null = session && { id: session.user.id, name: session.user.name || "", email: session.user.email, image: session.user.image ?? null, emailVerified: session.user.emailVerified };
    return await handleAppApi(request, (await params).path ?? [], {
      db: env.JOB_BOARD, user,
      onApplicantsViewed: async jobId => recordOutcome(new Request("https://ugc.community/dashboard/postings", { headers: await headers() }), "applicants_viewed", "/dashboard/postings/:id/applicants", { jobId }),
    });
  } catch (error) {
    console.error("App API request failed", error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 503 });
  }
}
export { handle as GET, handle as POST };
