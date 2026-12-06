import "server-only";
import { z } from "zod";
import { sendEmail } from "@/lib/email/transport";
import { ApplicationError } from "./applications";
import { applicantSession } from "./applicant-access";
import { boardBindings, spaceMediaBucket } from "./bindings";
import { sameOrigin } from "./http";
import { streamConfig } from "./stream";
import type { CollabMail } from "./collab-email";

/** Shared plumbing for the portfolio, rates, verified-work and report routes. */

export const siteOrigin = () => (process.env.BETTER_AUTH_URL || "https://ugc.community").replace(/\/$/, "");
export const collabMailer = (mail: CollabMail) => sendEmail(mail);
export const stream = () => streamConfig();

export function errorResponse(error: unknown, fallback: string) {
  if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
  console.error(fallback, error);
  return Response.json({ error: `${fallback}. Please try again.` }, { status: 503 });
}

/** A same-origin request from a signed-in, verified creator. */
export async function creatorRoute<T>(request: Request, fallback: string, run: (context: { userId: string; email: string; db: D1; }) => Promise<T>) {
  if (request.method !== "GET" && !sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await applicantSession();
    if (!user.emailVerified) throw new ApplicationError("Verify your email first", 403);
    const result = await run({ userId: user.id, email: user.email, db: (await boardBindings()).JOB_BOARD });
    return result instanceof Response ? result : Response.json(result ?? { ok: true });
  } catch (error) { return errorResponse(error, fallback); }
}
type D1 = Awaited<ReturnType<typeof boardBindings>>["JOB_BOARD"];

export { spaceMediaBucket as portfolioBucket };
