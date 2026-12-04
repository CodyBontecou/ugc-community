import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { Navbar, BackgroundBlobs, Footer } from "@/components/landing";
import { SubmissionForm } from "@/components/job-board/submission-form";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Post a UGC Job for Free — ugc.community", alternates: { canonical: "/post-job" } };
export default async function PostJobPage() {
  if (!await getServerSession()) redirect("/sign-in?callbackUrl=/post-job");
  return <div className="relative overflow-hidden min-h-screen"><BackgroundBlobs /><Navbar /><main className="container relative z-[1] max-w-6xl pt-28 sm:pt-32 pb-24">
    <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-clay">Post a job · free</p>
    <h1 className="mt-3 mb-3 text-[clamp(2.5rem,6vw,4rem)] leading-[1] tracking-[-0.02em]">Tell creators about <em className="text-rose-deep">the gig.</em></h1>
    <p className="mb-8 max-w-xl text-base text-warm-gray-600 sm:text-lg">Three short steps. It’s free, and we review every listing before it reaches creators.</p>
    <SubmissionForm />
    <p className="mt-8 text-sm"><a href="/dashboard/postings" className="inline-flex min-h-11 items-center font-medium text-clay underline underline-offset-4">View your postings and analytics</a></p>
  </main><Footer /></div>;
}
