import { z } from "zod";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { deleteCreatorSpace, getCreatorSpace, saveCreatorSpace } from "@/lib/job-board/spaces";
import type { D1Database } from "@/cloudflare-env";

async function handle(request: Request, work: (db: D1Database, userId: string) => Promise<unknown>) {
  if (request.method !== "GET" && !sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await applicantSession();
    if (!user.emailVerified) throw new ApplicationError("Verify your email before editing your space", 403);
    return Response.json(await work((await boardBindings()).JOB_BOARD, user.id));
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    if (error instanceof Error && error.message === "Request too large") return Response.json({ error: "That code is too large" }, { status: 413 });
    console.error("Creator space request failed", error);
    return Response.json({ error: "Could not save your space. Please try again." }, { status: 503 });
  }
}

export const GET = (request: Request) => handle(request, async (db, userId) => ({ space: await getCreatorSpace(db, userId) }));
export const PUT = (request: Request) => handle(request, async (db, userId) => saveCreatorSpace(db, userId, await readBody(request, 300_000)));
export const DELETE = (request: Request) => handle(request, async (db, userId) => { await deleteCreatorSpace(db, userId); return { space: null }; });
