import { redirect } from "next/navigation";
import { boardAdmin } from "@/lib/job-board/access";
import { analyticsDatabase } from "@/lib/analytics/server";
import { experimentReport } from "@/lib/experiments/report";
import { ExperimentReportView } from "@/components/analytics/experiment-report";
export const dynamic = "force-dynamic";
export default async function DesignExperimentPage() {
  if (!await boardAdmin()) redirect("/sign-in");
  let report;
  try { report = await experimentReport(await analyticsDatabase()); }
  catch { return <section role="alert" className="rounded-2xl border border-warm-gray-200 bg-surface p-6"><h2 className="text-2xl">Experiment results are unavailable</h2><p className="mt-3 text-sm text-warm-gray-600">Check the JOB_BOARD database binding. Collection is unaffected.</p></section>; }
  return <ExperimentReportView report={report} />;
}
