import * as z from "zod";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { moderateSpace } from "@/lib/job-board/space-moderation";

/** Admin decision on a creator's custom space: { action: "keep" | "restore" } or { action: "hide", note }. */
export async function POST(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  if (!await boardAdmin()) return Response.json({ error: "Admins only" }, { status: 403 });
  try {
    await moderateSpace((await boardBindings()).JOB_BOARD, (await params).userId, await readBody(request, 4_000));
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    console.error("Space moderation failed", error);
    return Response.json({ error: "Could not save that decision" }, { status: 503 });
  }
}
