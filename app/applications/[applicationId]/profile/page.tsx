import { BrandLink } from "@/components/brand-link";
import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { profileCalendar } from "@/lib/job-board/availability-links";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { CreatorProfilePage } from "@/components/job-board/creator-profile-page";
export const dynamic = "force-dynamic";
export const metadata = { title: "Applicant profile — ugc.community", robots: { index: false, follow: false } };
export default async function ApplicantProfilePage({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  const db = (await boardBindings()).JOB_BOARD;
  const application = await db.prepare("SELECT user_id, profile_json FROM board_applications WHERE id=? AND status='sent'").bind(applicationId).first<{ user_id: string; profile_json: string }>();
  if (!application) notFound();
  // The space is the creator's current one, not a snapshot: switching it off takes it off every page.
  const [space, calendar] = await Promise.all([visibleCreatorSpace(db, application.user_id), profileCalendar(db, application.user_id)]);
  return <div className="min-h-screen bg-warm-white"><main className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 sm:px-6 sm:py-10"><BrandLink href="/jobs" />
    <div><CreatorProfilePage calendar={calendar} profile={creatorProfileSchema.parse(JSON.parse(application.profile_json))} space={space} reportTarget={{ source: "application", id: applicationId }} eyebrowText="Applicant profile" contact={<>
      <p className="text-[15px] text-warm-gray-600">This is the profile sent with their application. Reply to the application email to contact them.</p>
      <a href="/post-job" className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900 underline underline-offset-4">Hiring again? Post your next job free →</a>
    </>} /></div>
  </main></div>;
}
