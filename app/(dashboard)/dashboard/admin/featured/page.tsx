import Link from "next/link";
import { redirect } from "next/navigation";
import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { featuredReport } from "@/lib/analytics/featured-report";
import { reportDays } from "@/lib/analytics/model";
import { FeaturedReportView } from "@/components/analytics/featured-report";
export const dynamic = "force-dynamic";
export default async function FeaturedAnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  if (!await boardAdmin()) redirect("/sign-in");
  const days = reportDays((await searchParams).days);
  let report;
  try { report = await featuredReport(await analyticsDatabase(), { days }); }
  catch { return <section role="alert" className="rounded-2xl border border-warm-gray-200 bg-surface p-6"><h2 className="text-2xl">Featured report is unavailable</h2><p className="mt-3 text-sm text-warm-gray-600">Check the JOB_BOARD database binding.</p><Link href="?days=30" className="mt-4 inline-block underline">Try again</Link></section>; }
  return <FeaturedReportView report={report} />;
}
