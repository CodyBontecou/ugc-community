import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeCheck } from "lucide-react";
import { boardBindings } from "@/lib/job-board/access";
import { publicCreator } from "@/lib/job-board/profiles";
import { profileCommunity } from "@/lib/job-board/profile-community";
import { publicBrand } from "@/lib/job-board/profile-brand";
import { accentVars } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar } from "@/components/job-board/creator-identity";
import { creatorLinks, nicheList } from "@/components/job-board/creator-display";
import { rateLines } from "@/lib/job-board/rates";
import { PrintButton } from "@/components/community/print-button";
import { FormPage } from "@/components/showcase/form-page";
import { OwnProfileMarker } from "@/components/analytics/own-profile-marker";
export const dynamic = "force-dynamic";

/**
 * A creator's media kit (spec A4): one page with the facts a brand forwards internally, ready to print or save as PDF.
 * Only for creators listed in the directory; it shows nothing the public profile doesn't.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const creator = await publicCreator((await boardBindings()).JOB_BOARD, (await params).slug);
  return { title: creator ? `${creator.profile.name} media kit — ugc.community` : "Media kit — ugc.community", robots: { index: false, follow: true } };
}

export default async function MediaKitPage({ params }: { params: Promise<{ slug: string }> }) {
  const db = (await boardBindings()).JOB_BOARD;
  const creator = await publicCreator(db, (await params).slug);
  if (!creator) notFound();
  const { profile } = creator;
  const [community, brand] = await Promise.all([profileCommunity(db, creator.userId, profile, "public"), publicBrand(db, creator.userId)]);
  const featured = (community.portfolio.some(item => item.featured) ? community.portfolio.filter(item => item.featured) : community.portfolio).slice(0, 3);
  const formats = [...new Set(community.portfolio.flatMap(item => item.formats))];
  const rates = rateLines(community.rates);
  const profileUrl = `https://ugc.community/ugc-creators/${creator.slug}`;
  const label = "mb-1.5 text-xs font-semibold uppercase tracking-wide text-warm-gray-500";
  return <FormPage><main className="mx-auto max-w-[820px] px-4 pt-2 print:max-w-none print:p-0 sm:px-6">
    <OwnProfileMarker creatorUserId={creator.userId} />
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <a href={`/ugc-creators/${creator.slug}`} className="text-sm text-warm-gray-700 underline underline-offset-4">← Back to profile</a>
      <PrintButton />
    </div>
    <article className="rounded-[14px] border border-field-line bg-surface p-7 [overflow-wrap:anywhere] print:border-0 print:p-0 sm:p-10">
      <header className="mb-7 flex flex-wrap items-start justify-between gap-4 border-b border-field-line pb-6">
        <div style={accentVars(brand.accent)} className="flex items-start gap-4"><CreatorAvatar name={profile.name} brand={brand} className="size-[72px] text-2xl print:[print-color-adjust:exact]" /><div><p className="text-sm text-warm-gray-600">UGC creator · media kit</p>
          <h1 className="text-[34px] font-bold leading-tight tracking-[-0.03em]">{profile.name}</h1>
          <p className="mt-1 text-lg text-warm-gray-700">{profile.headline}</p>
          {community.collabs.length > 0 && <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-[#0F5C2E] dark:text-[#8FE0B5] print:text-[#0F5C2E]"><BadgeCheck size={16} aria-hidden="true" />{community.collabs.length} verified {community.collabs.length === 1 ? "job" : "jobs"} through ugc.community</p>}</div></div>
        <dl className="text-sm"><dt className="sr-only">Profile</dt><dd className="font-mono text-warm-gray-700">{profileUrl.replace("https://", "")}</dd>
          {profile.location && <><dt className="sr-only">Location</dt><dd className="text-warm-gray-700">{profile.location}</dd></>}</dl>
      </header>
      <div className="grid gap-8 sm:grid-cols-[minmax(0,1fr)_240px]">
        <div className="space-y-6">
          {profile.bio && <section><h2 className={label}>About</h2><p className="whitespace-pre-line text-[15px] leading-relaxed text-warm-gray-800">{profile.bio}</p></section>}
          {featured.length > 0 && <section><h2 className={label}>Featured work</h2><ul className="space-y-1.5 text-[15px]">{featured.map(item => <li key={item.id}>
            <a href={item.url} className="underline underline-offset-4">{item.title}</a> <span className="text-warm-gray-600">· {item.platformLabel}{item.verifiedCompany ? ` · hired by ${item.verifiedCompany}` : ""}</span></li>)}</ul>
            <p className="mt-1.5 text-sm text-warm-gray-600">{community.portfolio.length} videos in the full portfolio.</p></section>}
          {community.collabs.length > 0 && <section><h2 className={label}>Verified work</h2><ul className="space-y-2.5 text-[15px]">{community.collabs.slice(0, 4).map(collab => <li key={collab.id}>
            <span className="font-medium">{collab.company}</span> · {collab.jobTitle}{collab.testimonial && <span className="block text-sm italic text-warm-gray-700">“{collab.testimonial}”{collab.byline ? ` — ${collab.byline}` : ""}</span>}</li>)}</ul></section>}
        </div>
        <aside className="space-y-6">
          {nicheList(profile.niches).length > 0 && <section><h2 className={label}>Niches</h2><p className="text-[15px] capitalize text-warm-gray-800">{nicheList(profile.niches).join(", ")}</p></section>}
          {formats.length > 0 && <section><h2 className={label}>Formats</h2><p className="text-[15px] text-warm-gray-800">{formats.join(", ")}</p></section>}
          {rates.length > 0 && <section><h2 className={label}>Starting rates (USD)</h2><dl className="text-sm">{rates.map(line => <div key={line.key} className="flex justify-between gap-3 py-0.5"><dt className="text-warm-gray-700">{line.label}</dt><dd className="font-mono">{line.value}</dd></div>)}</dl></section>}
          {profile.availability && <section><h2 className={label}>Availability</h2><p className="text-[15px] text-warm-gray-800">{profile.availability}</p></section>}
          {creatorLinks(profile).length > 0 && <section><h2 className={label}>Links</h2><ul className="space-y-0.5 text-sm">{creatorLinks(profile).map(link => <li key={link.label}><a href={link.url} className="underline underline-offset-4">{link.label}</a></li>)}</ul></section>}
        </aside>
      </div>
      <p className="mt-8 border-t border-field-line pt-4 text-xs text-warm-gray-600">Written by the creator. Verified jobs were confirmed by the brand that received the creator’s application through ugc.community.</p>
    </article>
  </main></FormPage>;
}
