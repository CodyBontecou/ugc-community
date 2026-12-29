import { getServerSession } from "@/lib/auth/session";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { PosterDashboard, type PosterStats } from "@/components/dashboard/poster-dashboard";
import { creatorAnalytics, type CreatorAnalytics } from "@/lib/analytics/creator-report";
import { postingReport } from "@/lib/analytics/postings";
import { RoleChooser } from "@/components/dashboard/role-choice";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { listCreatorApplications, type ApplicationHistoryEntry } from "@/lib/job-board/application-history";
import { dashboardRole, posterSummary, type DashboardRoleState, type PosterSummary } from "@/lib/job-board/dashboard-role";
import type { Metadata } from "next";
import { listCreatorCollabs } from "@/lib/job-board/collabs";
import { listPortfolio } from "@/lib/job-board/portfolio";
import { publicBrand } from "@/lib/job-board/profile-brand";
import type { PublicBrand } from "@/lib/job-board/profile-brand-shared";

export const metadata: Metadata = {
  title: "Dashboard — ugc.community",
  description: "Manage your creator profile, applications and job postings.",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getServerSession();
  if (!session) return null;
  const firstName = (session.user.name || "").trim().split(/\s+/)[0] || "there";

  let JOB_BOARD;
  // If the role can't be read, fall back to the creator dashboard rather than asking again.
  let role: DashboardRoleState = { role: "creator", source: "inferred" };
  try {
    JOB_BOARD = (await boardBindings()).JOB_BOARD;
    role = await dashboardRole(JOB_BOARD, session.user.id);
  } catch (error) {
    console.error("Reading dashboard role failed", error);
  }

  if (role.role === null) return <RoleChooser firstName={firstName} />;

  if (role.role === "brand") {
    let summary: PosterSummary | null = null, stats: PosterStats = null;
    if (JOB_BOARD) {
      const [summaryResult, reportResult] = await Promise.allSettled([posterSummary(JOB_BOARD, session.user.id), postingReport(JOB_BOARD, session.user.id, { days: 30 })]);
      if (summaryResult.status === "fulfilled") summary = summaryResult.value;
      else console.error("Loading poster summary failed", summaryResult.reason);
      // Analytics are a bonus here: if they fail, the dashboard still shows the listings.
      if (reportResult.status === "fulfilled") {
        // The server count (clicks through /go) covers every visitor; browser clicks also cover email apply. Show the larger.
        const { current, jobs } = reportResult.value;
        stats = { clicks: Math.max(current.clicks, current.sentToSite), byJob: Object.fromEntries(jobs.map(job => [job.id, { views: job.briefs, clicks: Math.max(job.clicks, job.sentToSite) }])) };
      }
      else console.error("Loading posting analytics failed", reportResult.reason);
    }
    return <PosterDashboard firstName={firstName} summary={summary} stats={stats} />;
  }

  let profile: Awaited<ReturnType<typeof getCreatorProfile>> | undefined;
  let applications: ApplicationHistoryEntry[] | null = null;
  let community: { videos: number; collabs: Awaited<ReturnType<typeof listCreatorCollabs>> } | undefined;
  let brand: PublicBrand | null = null;
  let analytics: CreatorAnalytics | null = null;
  if (JOB_BOARD) {
    const [profileResult, historyResult, portfolioResult, collabResult, brandResult] = await Promise.allSettled([
      getCreatorProfile(JOB_BOARD, session.user.id),
      listCreatorApplications(JOB_BOARD, session.user.id),
      listPortfolio(JOB_BOARD, session.user.id),
      listCreatorCollabs(JOB_BOARD, session.user.id),
      publicBrand(JOB_BOARD, session.user.id),
    ]);
    if (profileResult.status === "fulfilled") profile = profileResult.value;
    if (brandResult.status === "fulfilled") brand = brandResult.value;
    if (historyResult.status === "fulfilled") applications = historyResult.value;
    if (portfolioResult.status === "fulfilled" && collabResult.status === "fulfilled") community = { videos: portfolioResult.value.length, collabs: collabResult.value };
    if (profile?.searchable && profile.publicSlug) {
      // A bonus, like the brand side's stats: if it fails, the dashboard still shows everything else.
      try { analytics = await creatorAnalytics(JOB_BOARD, session.user.id, profile.publicSlug, 30); }
      catch (error) { console.error("Loading profile views failed", error); }
    }
  }
  return <DashboardShell userName={session.user.name || ""} profile={profile} applications={applications} community={community} brand={brand} analytics={analytics} />;
}
