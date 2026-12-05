import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { isDashboardRole, setDashboardRole } from "@/lib/job-board/dashboard-role";

/** Saves which dashboard the signed-in user wants: { role: "creator" | "brand" }. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in first" }, { status: 401 });
  const body = await readBody(request, 1_000).catch(() => null) as { role?: unknown } | null;
  if (!isDashboardRole(body?.role)) return Response.json({ error: "Choose creator or brand" }, { status: 400 });
  try {
    await setDashboardRole((await boardBindings()).JOB_BOARD, session.user.id, body.role);
    return Response.json({ ok: true, role: body.role });
  } catch (error) {
    console.error("Saving dashboard role failed", error);
    return Response.json({ error: "Could not save that. Please try again." }, { status: 503 });
  }
}
