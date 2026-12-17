import { boardBindings } from "@/lib/job-board/access";
import { claimDraft } from "@/lib/job-board/application-drafts";
import { draftSignInUrl } from "@/lib/auth/draft-sign-in";
import { sameOrigin } from "@/lib/job-board/http";

const redirect = (request: Request, path: string) => new Response(null, { status: 303, headers: { Location: new URL(path, request.url).pathname + (new URL(path, request.url).search) } });

/**
 * The confirm page's button (a POST, so mail scanners that open links don't use it). Uses the draft's link once and
 * hands over to better-auth's magic-link verify, which signs the creator in (creating the account) and continues to
 * the send step.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response("Invalid origin", { status: 403 });
  const form = await request.formData().catch(() => null);
  const token = String(form?.get("token") ?? ""), jobId = String(form?.get("jobId") ?? "");
  const safeJob = /^[a-zA-Z0-9-]{1,100}$/.test(jobId) ? jobId : null;
  const claim = await claimDraft((await boardBindings()).JOB_BOARD, token);
  if (!claim) return redirect(request, safeJob ? `/jobs/${safeJob}/apply/confirm?token=${encodeURIComponent(token.slice(0, 200))}` : "/jobs");
  const url = await draftSignInUrl({
    email: claim.email, name: claim.name,
    callbackURL: `/api/job-board/application-drafts/${claim.id}/send`,
    errorCallbackURL: `/jobs/${claim.jobId}/apply`,
  });
  return redirect(request, url);
}
