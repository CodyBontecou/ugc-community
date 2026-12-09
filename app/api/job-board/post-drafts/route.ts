import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { parseDraftFields, saveDraft } from "@/lib/job-board/post-drafts";

/** Saves the signed-in account's job form draft (lib/job-board/post-drafts.ts). The form calls it a few seconds after typing stops. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to save a draft" }, { status: 401 });
  let input: unknown;
  try { input = await readBody(request); } catch { return Response.json({ error: "Invalid or oversized request" }, { status: 400 }); }
  const fields = parseDraftFields((input as { fields?: unknown } | null)?.fields);
  if (!fields) return Response.json({ error: "Invalid draft" }, { status: 400 });
  try {
    const saved = await saveDraft((await boardBindings()).JOB_BOARD, session.user.id, fields);
    return Response.json({ saved });
  } catch (error) {
    console.error("Saving job draft failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "Could not save the draft" }, { status: 503 });
  }
}
