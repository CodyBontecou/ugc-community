import { recordOutcome } from "@/lib/analytics/server";
import * as z from "zod";
import { boardBindings } from "@/lib/job-board/access";
import { ApplicationError } from "@/lib/job-board/applications";
import { draftConfirmEmail, ipHash, saveApplicationDraft } from "@/lib/job-board/application-drafts";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { sendEmail } from "@/lib/email/transport";

/** Origin for links in emails: the configured app host, since Next may see an internal localhost URL. */
function siteOrigin(request: Request) {
  for (const value of [process.env.BETTER_AUTH_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (value) { try { return new URL(value).origin; } catch { /* Fall through. */ } }
  }
  return new URL(request.url).origin;
}

/** Signed-out quick apply: keep the application as a draft and email the link that confirms and sends it. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const db = (await boardBindings()).JOB_BOARD;
  let draftId: string | null = null;
  try {
    const body = await readBody(request, 20_000);
    const hash = await ipHash(request.headers.get("CF-Connecting-IP"), process.env.BETTER_AUTH_SECRET || "");
    const draft = await saveApplicationDraft(db, body, { ipHash: hash });
    draftId = draft.id;
    const origin = siteOrigin(request);
    const url = `${origin}/jobs/${draft.job.id}/apply/confirm?token=${encodeURIComponent(draft.token)}`;
    const content = draftConfirmEmail({ company: draft.job.company, title: draft.job.title, url, message: (body as { message: string }).message.trim(), origin });
    await sendEmail({ to: draft.email, ...content, headers: { "X-Application-Draft-ID": draft.id } });
    await recordOutcome(request, "application_draft_saved", "/jobs/:id/apply", { jobId: draft.job.id }, draft.id);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ApplicationError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) return Response.json({ error: error.issues[0]?.message }, { status: 400 });
    // The confirm email didn't go out: drop the draft so its link can't exist without the creator knowing.
    if (draftId) await db.prepare("DELETE FROM board_application_drafts WHERE id=? AND confirmed_at IS NULL").bind(draftId).run().catch(() => undefined);
    console.error("Application draft failed", error);
    return Response.json({ error: "We couldn’t email your confirm link. Nothing was sent; please try again." }, { status: 503 });
  }
}
