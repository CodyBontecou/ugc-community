import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { Navbar, Footer } from "@/components/landing";
import { SubmissionForm } from "@/components/job-board/submission-form";
import { boardBindings } from "@/lib/job-board/access";
import { relistDraft } from "@/lib/job-board/listing-actions";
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
  const title = draft?.find(([name]) => name === "title")?.[1];
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)] md:mt-16" />
    <main className="mx-auto max-w-[1200px] px-4 pb-[88px] pt-10 sm:px-6">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-1.5 text-[32px] tracking-[-0.035em]">{draft ? "Post it again" : "Post a job"}</h1>
          <p className="text-[15px] text-warm-gray-600">{draft ? <>We filled this in from “{title}”. Check the details, pick a new closing date, and it goes through review as a new listing.</> : "Free to post. Every listing is reviewed before it reaches the feed."}</p>
        </div>
        <a href="/dashboard/postings" className="inline-flex min-h-11 items-center text-sm text-warm-gray-600 hover:text-warm-gray-900 max-sm:-mt-3 max-sm:min-h-8">Your postings and analytics →</a>
      </div>
      <SubmissionForm initialDraft={draft || undefined} />
    </main><Footer /></div>;
}
