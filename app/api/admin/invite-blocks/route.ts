import * as z from "zod";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { setInviteBlock } from "@/lib/job-board/invites";

const input = z.object({ userId: z.string().min(1).max(100), blocked: z.boolean() });

/** Admin: stop a brand from inviting creators, or let it invite again. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  if (!await boardAdmin()) return Response.json({ error: "Admins only" }, { status: 403 });
  try {
    const { userId, blocked } = input.parse(await readBody(request, 1_000));
    await setInviteBlock((await boardBindings()).JOB_BOARD, userId, blocked, blocked ? "Stopped by an admin" : "");
    return Response.json({ ok: true, blocked });
  } catch (error) {
    if (error instanceof z.ZodError) return Response.json({ error: "Invalid request" }, { status: 400 });
    console.error("Invite block failed", error);
    return Response.json({ error: "Could not save that" }, { status: 503 });
  }
}
