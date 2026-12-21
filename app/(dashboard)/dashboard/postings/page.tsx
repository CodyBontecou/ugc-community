import { getServerSession } from "@/lib/auth/session";
import { analyticsDatabase } from "@/lib/analytics/server";
import { postingReport, postingPage, PostingNotFound } from "@/lib/analytics/postings";
import { reportDays } from "@/lib/analytics/model";
import { PostingNotFoundCard, PostingReportUnavailable, PostingReportView } from "@/components/analytics/posting-report";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your job postings — ugc.community", robots: { index: false, follow: false } };
export default async function YourPostingsPage({ searchParams }: { searchParams: Promise<{ days?: string; job?: string; page?: string; featured?: string; upgrade?: string; offer?: string }> }) {
  const session = await getServerSession();
  if (!session) return null; // Dashboard layout handles sign-in and account status.
  const params = await searchParams;
  if (params.job && params.job.length > 100) return <PostingNotFoundCard />;
  let report;
  try { report = await postingReport(await analyticsDatabase(), session.user.id, { days: reportDays(params.days), jobId: params.job, page: postingPage(params.page) }); }
  catch (error) {
    if (error instanceof PostingNotFound) return <PostingNotFoundCard />;
    console.error("Loading posting analytics failed", error);
    return <PostingReportUnavailable />;
  }
  return <PostingReportView report={report} featured={params.featured} upgrade={params.upgrade} offer={params.offer === "1"} accountEmail={session.user.email} />;
}
