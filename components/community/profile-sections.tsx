import { BadgeCheck } from "lucide-react";
import type { PublicCollab } from "@/lib/job-board/collabs-public";
import type { PublicPortfolioItem } from "@/lib/job-board/portfolio-shared";
import { rateLines, startingRate, formatRate, type Rates } from "@/lib/job-board/rates-shared";
import { ProfilePortfolio, ReportTestimonial } from "./profile-portfolio";

/** What the community features add to a creator's profile. Every part is left out when it is empty. */
export interface ProfileCommunity {
  portfolio: PublicPortfolioItem[];
  collabs: PublicCollab[];
  /** Rates this reader may see (lib/job-board/profiles.ts visibleRates), or null. */
  rates: Rates | null;
  /** The line under "Rates": public starting prices, or the ones sent with an application. */
  ratesNote?: string;
  ratesHeading?: string;
}

const label = "mb-2.5 text-sm font-medium text-warm-gray-600";
const monthYear = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** "3 verified jobs · 11 portfolio videos · Videos from $150", only the parts that exist. */
export function CommunityBadges({ community }: { community: ProfileCommunity }) {
  const verified = community.collabs.length, videos = community.portfolio.length, from = startingRate(community.rates);
  if (!verified && !videos && !from) return null;
  return <ul aria-label="Highlights" className="mb-5 flex flex-wrap items-center gap-2 text-sm">
    {verified > 0 && <li className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#E9F8EE] px-3 font-medium text-[#0F5C2E] dark:bg-[#12291D] dark:text-[#8FE0B5]"><BadgeCheck size={15} aria-hidden="true" />{verified} verified {verified === 1 ? "job" : "jobs"}</li>}
    {(videos > 0 || from) && <li className="text-warm-gray-600">
      {videos > 0 && `${videos} portfolio ${videos === 1 ? "video" : "videos"}`}{videos > 0 && from && " · "}
      {from && <>Videos from <span className="font-mono font-medium text-warm-gray-900">{formatRate(from)}</span></>}</li>}
  </ul>;
}

/**
 * "Verified work with" and a tile per brand that confirmed a hire, newest first, up to six. Brands that asked to
 * stay unnamed are left out. Tiles show initials; brand logos replace them once listings carry logos.
 */
export function VerifiedBrands({ community }: { community: ProfileCommunity }) {
  const companies = [...new Set(community.collabs.filter(collab => !collab.companyHidden).map(collab => collab.company.trim()).filter(Boolean))].slice(0, 6);
  if (!companies.length) return null;
  const initials = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, "").trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0).toUpperCase()).join("") || "·";
  return <div className="mb-5">
    <p className="mb-1.5 text-xs text-warm-gray-600">Verified work with</p>
    <ul className="flex flex-wrap gap-2">{companies.map(company => <li key={company} className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-field-line bg-surface pl-1 pr-3 text-sm font-medium text-warm-gray-900">
      <span aria-hidden="true" className="flex size-7 items-center justify-center rounded-[6px] bg-warm-gray-100 text-[11px] font-semibold text-warm-gray-700">{initials(company)}</span>{company}</li>)}</ul>
  </div>;
}

export function CommunityMain({ community, name, first }: { community: ProfileCommunity; name: string; first: string }) {
  return <>
    {community.portfolio.length > 0 && <ProfilePortfolio items={community.portfolio} name={name} />}
    {community.collabs.length > 0 && <section aria-labelledby="verified-heading" className="mb-10">
      <h2 id="verified-heading" className="mb-1 text-sm font-medium text-warm-gray-600">Verified work</h2>
      <p className="mb-3 text-sm text-warm-gray-600">Brands that confirmed they hired {first} through ugc.community.</p>
      <ul className="divide-y divide-field-line rounded-[12px] border border-field-line bg-surface">{community.collabs.map(collab => <li key={collab.id} className="p-5 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold text-warm-gray-900">{collab.company}</p>
          <p className="font-mono text-xs text-warm-gray-500">{monthYear(collab.decidedAt)}</p>
        </div>
        <p className="text-sm text-warm-gray-700">{collab.jobTitle}{collab.companyHidden && <span className="text-warm-gray-500"> · company name hidden at the brand’s request</span>}</p>
        <p className="mt-1 flex items-center gap-1 text-xs font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={13} aria-hidden="true" />Hired through ugc.community</p>
        {collab.testimonial && <figure className="mt-3 rounded-[8px] bg-warm-white p-3.5">
          <blockquote className="text-[15px] leading-relaxed text-warm-gray-800">“{collab.testimonial}”</blockquote>
          <figcaption className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-warm-gray-600">{collab.byline ? `${collab.byline}` : collab.company}<ReportTestimonial collabId={collab.id} company={collab.company} /></figcaption>
        </figure>}
      </li>)}</ul>
      <details className="mt-2 text-xs text-warm-gray-600"><summary className="cursor-pointer">Verified means the brand that received {first}’s application confirmed the hire. <span className="underline underline-offset-4">How verification works</span></summary>
        <p className="mt-1.5 max-w-[620px]">{first} applied to the job through ugc.community and later asked us to check. We emailed the address that received the application, and someone there said yes. We don’t check deliverables, payment or results. Testimonials are written by the brand; {first} can hide a job but can’t edit what the brand wrote.</p></details>
    </section>}
  </>;
}

export function RatesCard({ community }: { community: ProfileCommunity }) {
  const lines = rateLines(community.rates);
  if (!lines.length) return null;
  return <section aria-labelledby="rates-heading" className="rounded-[12px] border border-field-line bg-surface p-5">
    <h2 id="rates-heading" className="text-sm font-medium text-warm-gray-600">{community.ratesHeading ?? "Rates"}</h2>
    <p className="mb-3 text-xs text-warm-gray-600">{community.ratesNote ?? "Starting prices in USD. Final price depends on the brief."}</p>
    <dl className="divide-y divide-field-line text-sm">{lines.map(line => <div key={line.key} className="flex items-center justify-between gap-3 py-2">
      <dt className="text-warm-gray-700">{line.label}</dt><dd className="font-mono font-medium text-warm-gray-900">{line.value}</dd></div>)}</dl>
  </section>;
}
