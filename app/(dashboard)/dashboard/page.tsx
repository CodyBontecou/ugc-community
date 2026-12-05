import { getServerSession } from "@/lib/auth/session";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { PosterDashboard } from "@/components/dashboard/poster-dashboard";
import { RoleChooser } from "@/components/dashboard/role-choice";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { listCreatorApplications, type ApplicationHistoryEntry } from "@/lib/job-board/application-history";
import { dashboardRole, posterSummary, type DashboardRoleState, type PosterSummary } from "@/lib/job-board/dashboard-role";
import type { Metadata } from "next";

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
    let summary: PosterSummary | null = null;
    try { if (JOB_BOARD) summary = await posterSummary(JOB_BOARD, session.user.id); }
    catch (error) { console.error("Loading poster summary failed", error); }
    return <PosterDashboard firstName={firstName} summary={summary} />;
  }

  let profile: Awaited<ReturnType<typeof getCreatorProfile>> = null;
  let profileSaved: boolean | null = null;
  let applications: ApplicationHistoryEntry[] | null = null;
  if (JOB_BOARD) {
    const [profileResult, historyResult] = await Promise.allSettled([
      getCreatorProfile(JOB_BOARD, session.user.id),
      listCreatorApplications(JOB_BOARD, session.user.id),
    ]);
    if (profileResult.status === "fulfilled") {
      profile = profileResult.value;
      profileSaved = Boolean(profile);
    }
    if (historyResult.status === "fulfilled") applications = historyResult.value;
  }
  return <DashboardShell userName={session.user.name || "Creator"} profileSaved={profileSaved} profileShareId={profile?.shareId} applications={applications} />;
}
