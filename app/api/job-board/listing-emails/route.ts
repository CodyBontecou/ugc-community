import * as z from "zod";
import { getServerSession } from "@/lib/auth/session";
import { sendEmail } from "@/lib/email/transport";
import { boardBindings } from "@/lib/job-board/access";
import { finishReview } from "@/lib/job-board/finish-review";
import { releaseHeldApprovals } from "@/lib/job-board/held-approvals";
import { readBody, sameOrigin } from "@/lib/job-board/http";
import { confirmCode, domainTakesMail, isConfirmed, ListingEmailError, pendingEmails, sendConfirmation } from "@/lib/job-board/listing-emails";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pending") }),
  z.object({ action: z.literal("check"), email }),
  z.object({ action: z.literal("send"), email }),
  z.object({ action: z.literal("confirm"), email, code: z.string().max(20) }),
]);

/** The job form's "can this address receive mail?" step (lib/job-board/listing-emails.ts), for the signed-in poster. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
  const session = await getServerSession();
  if (!session) return Response.json({ error: "Sign in to confirm an address" }, { status: 401 });
  let input: z.infer<typeof schema>;
  try { input = schema.parse(await readBody(request, 2_000)); } catch { return Response.json({ error: "Invalid request" }, { status: 400 }); }
  const userId = session.user.id, secret = process.env.BETTER_AUTH_SECRET || "";
  try {
    const db = (await boardBindings()).JOB_BOARD;
    if (input.action === "pending") return Response.json({ emails: await pendingEmails(db, userId) });
    if (input.action === "check") {
      if (await isConfirmed(db, userId, input.email)) return Response.json({ confirmed: true });
      return Response.json({ confirmed: false, takesMail: await domainTakesMail(input.email) });
    }
    if (input.action === "send") {
      if (!await domainTakesMail(input.email)) throw new ListingEmailError("This domain can’t receive email. Check the address.");
      return Response.json(await sendConfirmation(db, message => sendEmail(message as Parameters<typeof sendEmail>[0]), { userId, email: input.email, secret, origin: process.env.BETTER_AUTH_URL }));
    }
    await confirmCode(db, { userId, email: input.email, code: input.code, secret });
    const live = await releaseHeldApprovals(db, userId, finishReview);
    return Response.json({ confirmed: true, live: live.length > 0 });
  } catch (error) {
    if (error instanceof ListingEmailError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Listing address confirmation failed", error instanceof Error ? error.message : error);
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 503 });
  }
}
