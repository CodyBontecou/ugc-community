import * as z from "zod";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings, spaceMediaBucket } from "@/lib/job-board/bindings";
import { ApplicationError } from "@/lib/job-board/applications";
import { sameOrigin } from "@/lib/job-board/http";
import type { D1Database, R2Bucket } from "@/cloudflare-env";

/** Shared handling for the custom space routes: same-origin writes, a verified account, and readable errors. */
export async function spaceRoute(request: Request, work: (context: { db: D1Database; bucket: () => Promise<R2Bucket>; userId: string }) => Promise<unknown>) {
  if (request.method !== "GET" && !sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await applicantSession();
    if (!user.emailVerified) throw new ApplicationError("Verify your email before editing your space", 403);
    return Response.json(await work({ db: (await boardBindings()).JOB_BOARD, bucket: spaceMediaBucket, userId: user.id }));
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    if (error instanceof Error && error.message === "Request too large") return Response.json({ error: "That is too large" }, { status: 413 });
    console.error("Creator space request failed", error);
    return Response.json({ error: "Could not save your space. Please try again." }, { status: 503 });
  }
}
