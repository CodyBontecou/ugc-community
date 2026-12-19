import * as z from "zod";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { createInvite, InviteError } from "@/lib/job-board/invites";

const input = z.object({ creatorSlug: z.string().regex(/^[a-z0-9-]{1,60}$/), jobId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) });

/** A brand invites a listed creator to apply to one of its live listings. The email goes out with the next cron run. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to invite creators" }, { status: 401 });
  try {
    const body = input.parse(await readBody(request, 1_000));
    const result = await createInvite((await boardBindings()).JOB_BOARD, { brandUserId: session.user.id, ...body });
    return Response.json(result);
  } catch (error) {
    if (error instanceof InviteError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: "Invalid request" }, { status: 400 });
    console.error("Invite failed", error);
    return Response.json({ error: "Could not send the invite. Please try again." }, { status: 503 });
  }
}
