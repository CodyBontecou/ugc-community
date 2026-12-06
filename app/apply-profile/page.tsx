import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile, type CreatorProfile } from "@/lib/job-board/profiles";
import { ProfileEditor } from "@/components/job-board/profile-editor";
import { SpaceEditor } from "@/components/job-board/space-editor";
import { getCreatorSpace } from "@/lib/job-board/spaces";
import { listSpaceUploads } from "@/lib/job-board/space-media";
import { authDb as db } from "@/lib/auth/db";
import { users } from "@/lib/auth/schema";
import { eq } from "drizzle-orm";
import { Navbar, Footer, BackgroundBlobs } from "@/components/landing";
export const dynamic = "force-dynamic";
export const metadata = { title: "Your quick-apply profile — ugc.community", robots: { index: false, follow: false } };
export default async function ApplyProfilePage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const session = await getServerSession();
  if (!session) redirect("/sign-in?callbackUrl=/apply-profile");
  const user = await applicantSession();
  const job = (await searchParams).job;
  const board = (await boardBindings()).JOB_BOARD;
  const saved = await getCreatorProfile(board, user.id);
  // The custom space needs a saved profile to sit under. undefined: unavailable, so the section is left out.
  const space = saved && user.emailVerified ? await getCreatorSpace(board, user.id).catch(() => undefined) : undefined;
  const uploads = space !== undefined ? await listSpaceUploads(board, user.id).catch(() => []) : [];
  const account = await db.query.users.findFirst({ where: eq(users.id, user.id) });
  const initial: CreatorProfile = saved?.profile || {
    name: account?.displayName || account?.name || "", headline: "", bio: account?.bio || "",
    location: "", niches: "", availability: "",
    instagram: "", tiktok: "", youtube: "", portfolio: account?.websiteUrl || "",
  };
  return <div className="relative overflow-hidden min-h-screen"><BackgroundBlobs /><Navbar /><main className="container relative z-[1] max-w-6xl pt-28 sm:pt-36 pb-20 space-y-8">
    {job && /^[a-zA-Z0-9-]+$/.test(job) && <a href={`/jobs/${job}/apply`} className="inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">Return to your application after saving</a>}
    <ProfileEditor initial={initial} initialShareId={saved?.shareId} initialSearchable={saved?.searchable} initialPublicSlug={saved?.publicSlug} accountEmail={user.email} accountName={saved?.profile.name || account?.displayName || account?.name || undefined} />
    {space !== undefined && <SpaceEditor initial={space} initialUploads={uploads} name={saved?.profile.name ?? ""} />}
    <a href="/dashboard#applications" className="inline-flex min-h-11 items-center font-semibold text-clay underline underline-offset-4">View your applications</a>
  </main><Footer /></div>;
}
