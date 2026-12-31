import "server-only";
import { boardBindings } from "@/lib/job-board/access";
import { isActiveAccount } from "@/lib/job-board/active-account";
import { getServerSession } from "./session";

/**
 * The signed-in session for a brand write route, or the response to return: 401 without a session, 403 unless the
 * account's status in D1 is 'active' (a suspended or banned account keeps its session cookie until it expires).
 */
export async function activeSession(signInMessage: string, headers?: HeadersInit) {
  const session = await getServerSession();
  if (!session) return Response.json({ error: signInMessage }, { status: 401, headers });
  if (!await isActiveAccount((await boardBindings()).JOB_BOARD, session.user.id)) return Response.json({ error: "Your account cannot do this" }, { status: 403, headers });
  return session;
}
