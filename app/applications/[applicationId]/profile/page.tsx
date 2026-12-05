import { BrandLink } from "@/components/brand-link";
import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { CreatorProfilePage } from "@/components/job-board/creator-profile-page";
import { BackgroundBlobs } from "@/components/landing/background-blobs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Applicant profile — ugc.community", robots: { index: false, follow: false } };
export default async function ApplicantProfilePage({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  const db = (await boardBindings()).JOB_BOARD;
  const application = await db.prepare("SELECT user_id, profile_json FROM board_applications WHERE id=? AND status='sent'").bind(applicationId).first<{ user_id: string; profile_json: string }>();
  if (!application) notFound();
  // The space is the creator's current one, not a snapshot: switching it off takes it off every page.
  const space = await visibleCreatorSpace(db, application.user_id);
  return <div className="relative min-h-screen overflow-hidden"><BackgroundBlobs /><main className="container relative z-[1] max-w-6xl space-y-6 py-8 sm:py-12"><BrandLink href="/jobs" />
    <div><CreatorProfilePage profile={creatorProfileSchema.parse(JSON.parse(application.profile_json))} space={space} reportTarget={{ source: "application", id: applicationId }} eyebrowText="Applicant profile" contact={<>
      <p className="text-[15px] text-warm-gray-600">This is the profile sent with their application. Reply to the application email to contact them.</p>
      <a href="/post-job" className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-clay hover:underline">Hiring again? Post your next job free →</a>
    </>} /></div>
  </main></div>;
}
