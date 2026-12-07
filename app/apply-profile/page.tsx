import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth/session";
import { applicantSession } from "@/lib/job-board/applicant-access";
import { boardBindings } from "@/lib/job-board/access";
import { getCreatorProfile, type CreatorProfile } from "@/lib/job-board/profiles";
import { ProfileEditor } from "@/components/job-board/profile-editor";
import { SpaceEditor } from "@/components/job-board/space-editor";
import { BrandKitEditor } from "@/components/job-board/brand-kit-editor";
import { ownBrand } from "@/lib/job-board/profile-brand";
import { getCreatorSpace } from "@/lib/job-board/spaces";
import { listSpaceUploads } from "@/lib/job-board/space-media";
import { authDb as db } from "@/lib/auth/db";
import { users } from "@/lib/auth/schema";
import { eq } from "drizzle-orm";
import { Navbar, Footer } from "@/components/landing";
import { calendarCard } from "@/lib/job-board/availability-links";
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
  // The brand kit also needs a saved profile; undefined (no profile, or before migration 0026) leaves it out.
  const brand = saved && user.emailVerified ? await ownBrand(board, user.id).catch(() => undefined) : undefined;
  const uploads = space !== undefined ? await listSpaceUploads(board, user.id).catch(() => []) : [];
  const account = await db.query.users.findFirst({ where: eq(users.id, user.id) });
  const initial: CreatorProfile = saved?.profile || {
    name: account?.displayName || account?.name || "", headline: "", bio: account?.bio || "",
    location: "", niches: "", availability: "",
    instagram: "", tiktok: "", youtube: "", portfolio: account?.websiteUrl || "",
  };
  const calendar = saved ? await calendarCard(board, user.id).catch(() => null) : undefined;
  const returnTo = job && /^[a-zA-Z0-9-]+$/.test(job) ? `/jobs/${job}/apply` : undefined;
  return <div className="min-h-screen bg-warm-white"><Navbar /><div aria-hidden="true" className="mt-14 h-0.5 sunset-fill md:mt-16" />
    <main className="mx-auto max-w-[1200px] px-4 pb-[88px] pt-9 sm:px-6">
      {returnTo && <p className="mb-5 rounded-[10px] border border-[#FFD0B8] bg-[#FFF3EC] px-4 py-3 text-sm dark:border-[#5A3A30] dark:bg-[#2A1C18]">Save your profile, then <a href={returnTo} className="font-medium underline underline-offset-4">go back to your application</a>.</p>}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="mb-1.5 text-[34px] leading-[1.05] tracking-[-0.035em]">{saved ? "Your creator profile" : "Set up your creator profile"}</h1>
          <p className="text-[15px] text-warm-gray-600">Add your details, generate a draft, and edit it before saving. We only use the facts you provide. Signed in as <span className="[overflow-wrap:anywhere]">{user.email}</span>.</p>
        </div>
        <a href="/dashboard#applications" className="inline-flex min-h-11 items-center text-sm text-warm-gray-600 hover:text-warm-gray-900">Your applications →</a>
      </div>
      <ProfileEditor initial={initial} initialShareId={saved?.shareId} initialSearchable={saved?.searchable} initialPublicSlug={saved?.publicSlug} returnTo={returnTo} calendar={calendar} />
      {brand && <div className="mt-10"><BrandKitEditor initial={brand} name={saved?.profile.name ?? ""} /></div>}
      {space !== undefined && <div className="mt-10"><SpaceEditor initial={space} initialUploads={uploads} name={saved?.profile.name ?? ""} /></div>}
    </main><Footer /></div>;
}
