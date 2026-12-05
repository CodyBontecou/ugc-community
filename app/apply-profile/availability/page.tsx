import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getServerSession } from "@/lib/auth/session";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile } from "@/lib/job-board/profiles";
import { emptyAvailability, getAvailability } from "@/lib/job-board/availability";
import { availabilityPath } from "@/lib/job-board/availability-links";
import { AvailabilityEditor } from "@/components/job-board/availability-editor";
import { Navbar, Footer } from "@/components/landing";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your availability — ugc.community", robots: { index: false, follow: false } };

export default async function AvailabilityPage() {
  if (!await getServerSession()) redirect("/sign-in?callbackUrl=/apply-profile/availability");
  const user = await applicantSession();
  const db = (await boardBindings()).JOB_BOARD;
  const profile = await getCreatorProfile(db, user.id);
  // The calendar sits under the profile and shares its links, so a profile comes first.
  if (!profile) redirect("/apply-profile");
  const found = await getAvailability(db, user.id);
  const path = availabilityPath(profile);
  const origin = (process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "");
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 bg-[linear-gradient(120deg,#FFC65C_0%,#FF9A8B_50%,#FF6B95_100%)] md:mt-16" />
    <main className="mx-auto max-w-[1240px] px-4 pb-16 pt-7 sm:px-6">
      <Link href="/apply-profile" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-warm-gray-600 hover:text-warm-gray-900"><ChevronLeft size={16} aria-hidden="true" />Creator profile</Link>
      <AvailabilityEditor initial={found?.availability || emptyAvailability()} savedAt={found?.updatedAt || null} shareUrl={`${origin}${path}`} previewHref={path} />
    </main><Footer /></div>;
}
