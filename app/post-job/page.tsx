import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { FormPage } from "@/components/showcase/page-shell";
import { SubmissionForm } from "@/components/job-board/submission-form";
import { boardBindings } from "@/lib/job-board/access";
import { openClarification } from "@/lib/job-board/clarifications";
import { editDraft, relistDraft, type EditDraft } from "@/lib/job-board/listing-actions";
import { editedListing } from "@/lib/job-board/listing-edits";
import { openDraft } from "@/lib/job-board/post-drafts";
import { featuredPrice } from "@/lib/job-board/listing-offer";
import { postedListing } from "@/lib/job-board/posted-listing";
import { Submitted } from "@/components/job-board/submitted";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Post a UGC Job for Free — ugc.community", alternates: { canonical: "/post-job" } };
export default async function PostJobPage({ searchParams }: { searchParams: Promise<{ from?: string; edit?: string; posted?: string; featured?: string }> }) {
  const session = await getServerSession();
  const params = await searchParams, from = params.from?.slice(0, 100), edit = params.edit?.slice(0, 100), posted = params.posted?.slice(0, 100);
  if (!session) redirect(`/sign-in?callbackUrl=${encodeURIComponent(posted ? `/post-job?posted=${posted}&featured=${params.featured === "success" ? "success" : "cancelled"}` : edit ? `/post-job?edit=${edit}` : from ? `/post-job?from=${from}` : "/post-job")}`);
  if (edit) return <EditListing jobId={edit} user={session.user} />;
  if (posted) return <Posted jobId={posted} userId={session.user.id} featured={params.featured} />;
  // An edit's own id (from an older link) opens the edit form for its live listing.
  const edited = from ? await editedListing((await boardBindings()).JOB_BOARD, from, session.user.id).catch(() => null) : null;
  if (edited) redirect(`/post-job?edit=${encodeURIComponent(edited)}`);
  // Posting a closed or rejected listing again starts from its saved terms. Only the owner's own listings load.
  let draft: [string, string][] | null = null;
  if (from) {
    try { draft = await relistDraft((await boardBindings()).JOB_BOARD, from, session.user.id); }
    catch (error) { console.error("Loading listing to post again failed", error); }
  }
  // A listing waiting for changes opens for the brand to fix, with the questions that were asked.
  let changes: Awaited<ReturnType<typeof openClarification>> = null;
  if (from && draft) {
    try { changes = await openClarification((await boardBindings()).JOB_BOARD, from, session.user.id); }
    catch (error) { console.error("Loading listing questions failed", error); }
  }
  // A new listing picks up the draft saved on the server, so it opens on any device (and from the reminder email).
  let saved: Awaited<ReturnType<typeof openDraft>> = null;
  if (!from) {
    try { saved = await openDraft((await boardBindings()).JOB_BOARD, session.user.id); }
    catch (error) { console.error("Loading saved job draft failed", error); }
  }
  // Standard or Featured is chosen while posting a new listing; one sent back for changes already had the choice.
  let featured: Awaited<ReturnType<typeof featuredPrice>> | undefined;
  if (!changes && process.env.STRIPE_SECRET_KEY) {
    try { featured = await featuredPrice((await boardBindings()).JOB_BOARD); }
    catch (error) { console.error("Loading the Featured price failed", error); }
  }
  const title = draft?.find(([name]) => name === "title")?.[1];
  return <FormPage wide>
    <main className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-1.5 text-[32px] tracking-[-0.035em]">{changes ? "Update your listing" : draft ? "Post it again" : "Post a job"}</h1>
          <p className="text-[15px] text-warm-gray-600">{changes ? <>We filled this in from “{title}”. Answer the questions below and save: the listing goes back to review.</> : draft ? <>We filled this in from “{title}”. Check the details, pick a new closing date, and it goes through review as a new listing.</> : "Free to post. Every listing is reviewed before it reaches the feed."}</p>
        </div>
        <a href="/dashboard/postings" className="inline-flex min-h-11 items-center text-sm text-warm-gray-600 hover:text-warm-gray-900 max-sm:-mt-3 max-sm:min-h-8">Your postings and analytics →</a>
      </div>
      <SubmissionForm accountEmail={session.user.email} initialDraft={draft || undefined} savedDraft={saved || undefined} featured={featured} changes={changes ? { jobId: from!, questions: changes.questions, expiresAt: changes.expires_at } : undefined} />
    </main></FormPage>;
}

/** Back from the checkout the form opened (or its Back button): the listing in review, and whether Featured was paid. */
async function Posted({ jobId, userId, featured }: { jobId: string; userId: string; featured?: string }) {
  const job = await postedListing((await boardBindings()).JOB_BOARD, jobId, userId).catch(error => { console.error("Loading the posted listing failed", error); return null; });
  const result = featured === "success" ? "success" : "cancelled";
  // Reviewed meanwhile, or not theirs: their postings say where every listing stands.
  if (!job) redirect(`/dashboard/postings?featured=${result}`);
  return <FormPage wide>
    <main className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6">
      <h1 className="sr-only">Job submitted</h1>
      <Submitted jobId={job.id} submittedAt={job.submittedAt} title={job.title} company={job.company} deliverables={job.deliverables} pay={job.pay} inboxEmail={null}
        outcome={job.paid ? { status: "paid" } : result === "success" ? { status: "confirming" } : { status: "unpaid", cents: job.cents, full: job.full }} />
    </main></FormPage>;
}

/**
 * The form for changing a listing that is live or waiting for review. Changes to a live one wait for review as an edit
 * (lib/job-board/listing-edits.ts) and the listing stays up; one still in review is updated in its place in the queue.
 */
async function EditListing({ jobId, user }: { jobId: string; user: { id: string; email: string } }) {
  let draft: EditDraft | null = null, failed = false;
  let questions: Awaited<ReturnType<typeof openClarification>> = null;
  try {
    const db = (await boardBindings()).JOB_BOARD;
    draft = await editDraft(db, jobId, user.id);
    if (draft?.openEditId) questions = await openClarification(db, draft.openEditId, user.id);
  } catch (error) { failed = true; console.error("Loading listing to edit failed", error); }
  const title = draft?.fields.find(([name]) => name === "title")?.[1];
  return <FormPage wide>
    <main className="mx-auto max-w-[1200px] px-4 pt-2 sm:px-6">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="mb-1.5 text-[32px] tracking-[-0.035em]">Edit your listing</h1>
          <p className="max-w-[640px] text-[15px] text-warm-gray-600 [overflow-wrap:anywhere]">{draft
            ? draft.pending ? <>“{title}” is waiting for review and isn’t live yet. We’ll review the version you save here, and it keeps its place in the queue.</>
            : <>{draft.openEditId ? "These are the changes you already sent; saving replaces them. " : ""}“{title}” stays live as it is until we approve your changes. Its link, applications and stats stay the same.</>
            : failed ? "We couldn’t load your listing. Please try again in a moment."
            : <>Only a listing that is live or waiting for review can be edited, from the account that posted it. You’re signed in as {user.email}. A closed listing can be posted again from your postings.</>}</p>
        </div>
        <a href={draft ? `/dashboard/postings?job=${encodeURIComponent(jobId)}` : "/dashboard/postings"} className="inline-flex min-h-11 items-center text-sm text-warm-gray-600 hover:text-warm-gray-900 max-sm:-mt-3 max-sm:min-h-8">{draft ? "Back to the listing" : "Your postings"} →</a>
      </div>
      {draft && <SubmissionForm accountEmail={user.email} initialDraft={draft.fields} edit={{ jobId, pending: draft.pending }} changes={questions ? { jobId: draft.openEditId!, questions: questions.questions, expiresAt: questions.expires_at } : undefined} />}
    </main></FormPage>;
}
