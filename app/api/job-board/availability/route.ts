import * as z from "zod";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { saveAvailability } from "@/lib/job-board/availability";

/** Saves the signed-in creator's availability calendar. It sits under their profile, so one has to exist. */
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const user = await applicantSession();
    const db = (await boardBindings()).JOB_BOARD;
    if (!await getCreatorProfile(db, user.id)) throw new ApplicationError("Save your creator profile first", 409);
    return Response.json(await saveAvailability(db, user.id, await readBody(request, 100_000)));
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    return Response.json({ error: "We couldn’t save your availability. Your changes are still here. Please try again." }, { status: 503 });
  }
}
