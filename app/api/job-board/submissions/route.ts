import { recordOutcome } from "@/lib/analytics/server";
import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { spaceMediaBucket } from "@/lib/job-board/bindings";
import { structuredSubmissionSchema } from "@/lib/job-board/structured";
import { SubmissionError, submitStructuredJob } from "@/lib/job-board/store";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { shadowScore } from "@/lib/job-board/decision-shadow-context";
import { markDraftPosted } from "@/lib/job-board/post-drafts";
import { domainTakesMail, sendDueConfirmations } from "@/lib/job-board/listing-emails";
import { sendEmail } from "@/lib/email/transport";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const session = await getServerSession();
    if (!session) return Response.json({ error: "Create an account or sign in to post a job" }, { status: 401 });
    let input: unknown;
    try { input = await readBody(request); } catch { return Response.json({ error: "Invalid or oversized request" }, { status: 400 }); }
    const parsed = structuredSubmissionSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return Response.json({ error: issue?.message || "Complete all required fields", field: issue?.path.join(".") }, { status: 400 });
    }
    // Typos in the domain are caught here; whether the mailbox exists is what the emailed code proves.
    for (const field of ["contactEmail", "applicationEmail"] as const) {
      const email = parsed.data[field];
      if (email && !await domainTakesMail(email)) return Response.json({ error: `${email.split("@").pop()} can’t receive email. Check the address.`, field }, { status: 400 });
    }
    const { JOB_BOARD } = await boardBindings();
    // Answering a "needs changes" request saves onto that listing instead of creating a new one.
    const resubmit = typeof (input as { resubmitJobId?: unknown })?.resubmitJobId === "string" ? (input as { resubmitJobId: string }).resubmitJobId.slice(0, 100) : undefined;
    // Changes to a live listing wait for review as an edit of it (lib/job-board/listing-edits.ts); changes to one still in review are saved onto it.
    const edit = typeof (input as { editJobId?: unknown })?.editJobId === "string" ? (input as { editJobId: string }).editJobId.slice(0, 100) : undefined;
    // Example video titles and thumbnails are fetched now (in parallel, 8 s timeouts), so the job page has them at publication.
    const id = await submitStructuredJob(JOB_BOARD, parsed.data, { id: session.user.id, email: parsed.data.contactEmail }, undefined, resubmit, { bucket: await spaceMediaBucket() }, edit);
    // Addresses nobody confirmed yet get their code now; the 10-minute cron sends it if this fails. The listing is saved either way.
    if (process.env.BETTER_AUTH_SECRET) await sendDueConfirmations(JOB_BOARD, message => sendEmail(message as Parameters<typeof sendEmail>[0]), { secret: process.env.BETTER_AUTH_SECRET, origin: process.env.BETTER_AUTH_URL, jobId: id })
      .catch(error => console.error("Listing address confirmation failed; the cron sweep will retry", error instanceof Error ? error.message : error));
    // `live`: the listing is up and stays as it was. It can have been approved while the form was open.
    if (edit) return Response.json({ id: edit, status: "pending_review", live: id !== edit }, { status: 201 });
    // A new listing closes the account's saved draft, so no "finish your listing" email goes out for it.
    if (!resubmit) await markDraftPosted(JOB_BOARD, session.user.id, id).catch(error => console.error("Closing job draft failed", error instanceof Error ? error.message : error));
    await recordOutcome(request, "job_submitted", "/post-job", {}, id);
    await shadowScore("job", id);
    return Response.json({ id, status: "pending_review" }, { status: 201 });
  } catch (error) {
    if (error instanceof SubmissionError) return Response.json({ error: error.message, field: "applicationUrl" }, { status: 400 });
    if (error instanceof Error && /^Daily (submission|edit) limit reached$/.test(error.message)) return Response.json({ error: error.message }, { status: 429 });
    return Response.json({ error: "Could not save your job. Please try again." }, { status: 503 });
  }
}
