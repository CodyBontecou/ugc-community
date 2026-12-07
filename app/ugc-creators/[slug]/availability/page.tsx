import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Navbar, Footer } from "@/components/landing";
import { AvailabilityCalendar } from "@/components/job-board/availability-calendar";
import { boardBindings } from "@/lib/job-board/access";
import { publicCreator } from "@/lib/job-board/profiles";
import { sharedAvailability } from "@/lib/job-board/availability";
import { publicBrand } from "@/lib/job-board/profile-brand";

export const dynamic = "force-dynamic";
// The calendar changes often and repeats the profile, so the profile page is the one to index.
export const metadata = { title: "Availability — ugc.community", robots: { index: false, follow: true } };

export default async function CreatorAvailabilityPage({ params }: { params: Promise<{ slug: string }> }) {
  const db = (await boardBindings()).JOB_BOARD;
  const creator = await publicCreator(db, (await params).slug);
  const availability = creator ? await sharedAvailability(db, creator.userId) : null;
  if (!creator || !availability) notFound();
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 sunset-fill md:mt-16" />
    <main className="mx-auto max-w-[1200px] px-4 pb-16 pt-6 sm:px-6">
      <a href={`/ugc-creators/${creator.slug}`} className="mb-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-warm-gray-700 hover:text-warm-gray-900"><ArrowLeft size={16} aria-hidden="true" />{creator.profile.name}’s profile</a>
      <AvailabilityCalendar brand={await publicBrand(db, creator.userId)} name={creator.profile.name} headline={creator.profile.headline} availability={availability} profileHref={`/ugc-creators/${creator.slug}`} />
    </main><Footer /></div>;
}
