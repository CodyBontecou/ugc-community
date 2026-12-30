import { cookies } from "next/headers";
import { getServerSession } from "@/lib/auth/session";
import { analyticsDatabase } from "@/lib/analytics/server";
import { postingReport, postingPage, PostingNotFound } from "@/lib/analytics/postings";
import { reportDays } from "@/lib/analytics/model";
import { PostingNotFoundCard, PostingReportUnavailable, PostingReportView } from "@/components/analytics/posting-report";
import { UnconfirmedEmails } from "@/components/job-board/confirm-email";
import { featuredPrice, listingOffer } from "@/lib/job-board/listing-offer";
import { OFFER_STRIP_COOKIE } from "@/lib/job-board/listing-offer-terms";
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
  // The report works without the offer, so a failed price only leaves the offer out.
  const db = await analyticsDatabase(), unavailable = (error: unknown) => { console.error("Loading the Featured offer failed", error); return null; };
  const [offer, price] = await Promise.all([
    report.jobId ? listingOffer(db, report.jobId, session.user.id).catch(unavailable) : null,
    report.jobId || !report.totalJobs ? null : featuredPrice(db).catch(unavailable),
  ]);
  return <><UnconfirmedEmails className="mb-6" /><PostingReportView report={report} featured={params.featured} upgrade={params.upgrade} open={params.offer === "1" ? "boost" : params.offer === "featured" ? "featured" : undefined}
    offer={offer} price={price && !price.full ? price.cents : null} hideStrip={(await cookies()).has(OFFER_STRIP_COOKIE)} accountEmail={session.user.email} /></>;
}
