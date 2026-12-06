import Link from "next/link";
import { redirect } from "next/navigation";
import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { analyticsReport } from "@/lib/analytics/report";
import { reportDays } from "@/lib/analytics/model";
import { AnalyticsReportView } from "@/components/analytics/analytics-report";
import { liveVisitors } from "@/lib/analytics/live";
import { LiveNow } from "@/components/analytics/live-now";
import { outcomeSummary } from "@/lib/job-board/listing-reports";
export const dynamic = "force-dynamic";
export default async function ProductAnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  if (!await boardAdmin()) redirect("/sign-in");
  const days = reportDays((await searchParams).days);
  let report, live = null, outcomes = null;
  try {
    const db = await analyticsDatabase(), end = new Date(), start = new Date(end.getTime() - days * 86400_000);
    [report, live, outcomes] = await Promise.all([analyticsReport(db, days, end), liveVisitors(db).catch(() => null), outcomeSummary(db, start.toISOString(), end.toISOString()).catch(() => null)]);
  }
  catch { return <section role="alert" className="rounded-2xl border border-warm-gray-200 bg-surface p-6"><h2 className="text-2xl">Analytics is unavailable</h2><p className="mt-3 text-sm text-warm-gray-600">Check the JOB_BOARD database binding and apply migration 0004_behavior_analytics. Tracking failures do not interrupt applications or job submissions.</p><Link href="?days=30" className="mt-4 inline-block underline">Try again</Link></section>; }
  return <div className="space-y-8"><LiveNow initial={live} /><AnalyticsReportView report={report} />{outcomes && <ListingOutcomes days={days} {...outcomes} />}</div>;
}

/** Answers to the two-week "did you hire anyone?" email (lib/job-board/listing-reports.ts), by when it was sent. */
function ListingOutcomes({ days, statsSent, asked, hired, notYet, no }: { days: number; statsSent: number; asked: number; hired: number; notYet: number; no: number }) {
  const answered = hired + notYet + no;
  const rows: [string, number][] = [["Stats emails sent", statsSent], ["Asked whether they hired", asked], ["Answered", answered], ["Hired someone", hired], ["Not yet", notYet], ["No one suitable", no]];
  return <section className="rounded-2xl border border-warm-gray-200 bg-surface p-6">
    <h3 className="text-xl font-semibold">Listing outcomes</h3>
    <p className="mt-2 text-sm text-warm-gray-600">From the listing report emails to brands, last {days} days. Only listings posted from an account get them. {asked ? `${Math.round(answered / asked * 100)}% answered.` : ""}</p>
    <dl className="mt-4 grid gap-4 sm:grid-cols-3">{rows.map(([label, value]) => <div key={label}><dt className="text-sm text-warm-gray-600">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString("en-US")}</dd></div>)}</dl>
  </section>;
}
