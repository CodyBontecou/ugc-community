import { BrandLink } from "@/components/brand-link";
import { notFound } from "next/navigation";
import { boardBindings } from "@/lib/job-board/access";
import { profileCalendar } from "@/lib/job-board/availability-links";
import { creatorProfileSchema } from "@/lib/job-board/profiles";
import { visibleCreatorSpace } from "@/lib/job-board/spaces";
import { CreatorProfilePage } from "@/components/job-board/creator-profile-page";
import { profileCommunity } from "@/lib/job-board/profile-community";
import { publicBrand } from "@/lib/job-board/profile-brand";
export const dynamic = "force-dynamic";
export const metadata = { title: "Applicant profile — ugc.community", robots: { index: false, follow: false } };
export default async function ApplicantProfilePage({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  const db = (await boardBindings()).JOB_BOARD;
  const application = await db.prepare("SELECT user_id, profile_json, message, job_title, company, created_at FROM board_applications WHERE id=? AND status='sent'").bind(applicationId)
    .first<{ user_id: string; profile_json: string; message: string; job_title: string; company: string; created_at: string }>();
  if (!application) notFound();
  const profile = creatorProfileSchema.parse(JSON.parse(application.profile_json));
  // The space, portfolio and verified work are the creator's current ones: removing something takes it off every page.
  // Rates and the message are what was sent.
  const [space, calendar, community, brand] = await Promise.all([visibleCreatorSpace(db, application.user_id), profileCalendar(db, application.user_id),
    profileCommunity(db, application.user_id, profile, "application", application.created_at), publicBrand(db, application.user_id)]);
  const first = profile.name.trim().split(/\s+/)[0] || profile.name;
  const applied = new Date(application.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return <div className="min-h-screen bg-warm-white"><main className="mx-auto max-w-[1200px] space-y-6 px-4 py-8 sm:px-6 sm:py-10"><BrandLink href="/jobs" />
    <div><p className="mb-4 text-sm text-warm-gray-600">Applied to <strong className="font-medium text-warm-gray-900">{application.job_title}</strong> · {application.company} · {applied}</p>
      <CreatorProfilePage brand={brand} calendar={calendar} profile={profile} community={community} space={space} lead={<section className="mb-10 rounded-[12px] border border-field-line bg-surface p-5"><h2 className="mb-2 text-sm font-medium text-warm-gray-600">{first}’s message</h2><p className="whitespace-pre-line text-[15px] leading-relaxed text-warm-gray-800">{application.message}</p></section>} reportTarget={{ source: "application", id: applicationId }} eyebrowText="Applicant profile" contact={<>
      <p className="text-[15px] text-warm-gray-600">This is the profile sent with their application. Reply to the application email to contact them.</p>
      <a href="/post-job" className="inline-flex min-h-11 items-center text-sm font-medium text-warm-gray-900 underline underline-offset-4">Hiring again? Post your next job free →</a>
    </>} /></div>
  </main></div>;
}
