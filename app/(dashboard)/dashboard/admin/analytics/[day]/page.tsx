import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { analyticsDayReport, reportDay } from "@/lib/analytics/day";
import { DayReportView } from "@/components/analytics/day-report";
export const dynamic = "force-dynamic";
export default async function AnalyticsDayPage({ params, searchParams }: { params: Promise<{ day: string }>; searchParams: Promise<{ sessions?: string }> }) {
  if (!await boardAdmin()) redirect("/sign-in");
  const day = reportDay((await params).day);
  if (!day) notFound();
  const allSessions = (await searchParams).sessions === "all";
  let report;
  try { report = await analyticsDayReport(await analyticsDatabase(), day, { allSessions }); }
  catch (error) {
    console.error("Loading the analytics day failed", error);
    return <section role="alert" className="rounded-2xl border border-warm-gray-200 bg-surface p-6"><h2 className="text-2xl">This day is unavailable</h2><p className="mt-3 text-sm text-warm-gray-600">The analytics database didn’t answer.</p><Link href="/dashboard/admin/analytics" className="mt-4 inline-block underline">Back to analytics</Link></section>;
  }
  return <DayReportView report={report} allSessions={allSessions} />;
}
