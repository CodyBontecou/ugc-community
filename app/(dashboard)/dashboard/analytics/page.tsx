import { getServerSession } from "@/lib/auth/session";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { creatorAnalytics } from "@/lib/analytics/creator-report";
import { reportDays } from "@/lib/analytics/model";
import { CreatorAnalyticsLocked, CreatorReportView } from "@/components/analytics/creator-report";
export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics — ugc.community", robots: { index: false, follow: false } };

/** A creator's own profile analytics. Everything is read for the signed-in account; no other creator can be asked for. */
export default async function CreatorAnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const session = await getServerSession();
  if (!session) return null; // Dashboard layout handles sign-in and account status.
  const { days } = await searchParams;
  let profile, report;
  try {
    const db = (await boardBindings()).JOB_BOARD;
    profile = await getCreatorProfile(db, session.user.id);
    if (profile?.searchable && profile.publicSlug) report = await creatorAnalytics(db, session.user.id, profile.publicSlug, reportDays(days));
  } catch (error) {
    console.error("Loading creator analytics failed", error);
    return <section role="alert" className="rounded-[12px] border border-field-line bg-surface p-6"><h1 className="text-2xl">Analytics are temporarily unavailable</h1><p className="mt-3 text-sm text-warm-gray-600">Please try again shortly.</p></section>;
  }
  if (!report || !profile?.publicSlug) return <CreatorAnalyticsLocked hasProfile={Boolean(profile)} />;
  const path = `/ugc-creators/${profile.publicSlug}`;
  return <CreatorReportView report={report} profilePath={path} profileUrl={`${(process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "")}${path}`} />;
}
