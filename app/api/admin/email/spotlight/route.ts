import * as z from "zod";
import { boardAdmin, boardBindings } from "@/lib/job-board/access";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { removeSpotlight, saveSpotlight, SpotlightError } from "@/lib/email-list/spotlights";

function failure(error: unknown) {
  if (error instanceof SpotlightError) return Response.json({ error: error.message }, { status: 400 });
  if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
  console.error("Spotlight update failed", error);
  return Response.json({ error: "Could not save the spotlight" }, { status: 503 });
}

/** Admin: set the creator spotlight for a Monday's jobs email. { edition, slug, blurb, consented: true } */
export async function PUT(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await boardAdmin();
  if (!session) return Response.json({ error: "Admins only" }, { status: 403 });
  try {
    const edition = await saveSpotlight((await boardBindings()).JOB_BOARD, await readBody(request, 4_000), session.user.email);
    return Response.json({ ok: true, edition });
  } catch (error) { return failure(error); }
}

/** Admin: remove a Monday's spotlight. ?edition=YYYY-MM-DD */
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  if (!await boardAdmin()) return Response.json({ error: "Admins only" }, { status: 403 });
  try {
    await removeSpotlight((await boardBindings()).JOB_BOARD, new URL(request.url).searchParams.get("edition") || "");
    return Response.json({ ok: true });
  } catch (error) { return failure(error); }
}
