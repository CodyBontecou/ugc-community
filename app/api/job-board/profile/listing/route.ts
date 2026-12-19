import * as z from "zod";
import { recordOutcome } from "@/lib/analytics/server";
import { LISTING_PROMPTS } from "@/lib/analytics/browser";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { setListed } from "@/lib/job-board/profiles";

const input = z.object({ listed: z.boolean(), prompt: z.enum(LISTING_PROMPTS) });

/** Turns the creator's directory listing on or off from a prompt (the profile editor's checkbox saves it with the profile). */
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await applicantSession();
    const { listed, prompt } = input.parse(await readBody(request, 1_000));
    const saved = await setListed((await boardBindings()).JOB_BOARD, user.id, listed);
    if (!saved) return Response.json({ error: "Save your creator profile first" }, { status: 409 });
    if (listed) await recordOutcome(request, "creator_listed", "/dashboard", { prompt });
    return Response.json({ listed: saved.searchable, publicSlug: saved.publicSlug });
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: "Invalid request" }, { status: 400 });
    return Response.json({ error: "Could not update your listing. Please try again." }, { status: 503 });
  }
}
