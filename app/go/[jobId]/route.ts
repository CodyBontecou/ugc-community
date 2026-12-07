import { getCloudflareContext } from "@opennextjs/cloudflare";
import { applyDestination, countableClick, recordApplyClick } from "@/lib/job-board/apply-clicks";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "strict-origin-when-cross-origin" };

/** Counts a click on a listing's Apply link and redirects to the brand's site (lib/job-board/apply-clicks.ts). */
async function go(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(jobId)) return new Response("Not found", { status: 404, headers });
  const { env, ctx } = await getCloudflareContext({ async: true });
  if (!env.JOB_BOARD) return Response.redirect(new URL(`/jobs/${jobId}`, request.url), 302);
  const destination = await applyDestination(env.JOB_BOARD, jobId).catch(() => null);
  const location = new URL(destination?.url ?? `/jobs/${jobId}`, request.url).href;
  if (destination?.live && countableClick(request)) {
    // One opaque key per IP keeps a script from inflating a listing's count; the IP is not stored.
    const ip = request.headers.get("cf-connecting-ip");
    ctx.waitUntil((async () => {
      if (env.PUBLIC_API_RATE_LIMITER && ip && !(await env.PUBLIC_API_RATE_LIMITER.limit({ key: `go:${ip}` })).success) return;
      await recordApplyClick(env.JOB_BOARD, jobId);
    })().catch(() => console.warn("Apply click could not be counted")));
  }
  return new Response(null, { status: 302, headers: { ...headers, Location: location } });
}
export { go as GET, go as HEAD };
