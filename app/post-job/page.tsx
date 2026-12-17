import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { FormPage } from "@/components/showcase/page-shell";
import { SubmissionForm } from "@/components/job-board/submission-form";
import { boardBindings } from "@/lib/job-board/access";
import { openClarification } from "@/lib/job-board/clarifications";
import { relistDraft } from "@/lib/job-board/listing-actions";
import { openDraft } from "@/lib/job-board/post-drafts";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Post a UGC Job for Free — ugc.community", alternates: { canonical: "/post-job" } };
export default async function PostJobPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const session = await getServerSession();
  const from = (await searchParams).from?.slice(0, 100);
  if (!session) redirect(`/sign-in?callbackUrl=${encodeURIComponent(from ? `/post-job?from=${from}` : "/post-job")}`);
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
      <SubmissionForm accountEmail={session.user.email} initialDraft={draft || undefined} savedDraft={saved || undefined} changes={changes ? { jobId: from!, questions: changes.questions, expiresAt: changes.expires_at } : undefined} />
    </main></FormPage>;
}
