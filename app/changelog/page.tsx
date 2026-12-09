import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SitePage } from "@/components/showcase/page-shell";
import { changelogWeeks, weekLabel, weeksFor, type Audience, type Inline } from "@/lib/changelog";

// What changed on ugc.community, week by week: one tab for creators, one for brands (content/changelog/).
type Params = Promise<{ for?: string | string[] }>;

const TABS: { audience: Audience; label: string; intro: string }[] = [
  { audience: "creators", label: "For creators", intro: "New ways to find paid UGC jobs, apply and get found by brands." },
  { audience: "brands", label: "For brands", intro: "New ways to post jobs, reach creators and see what your listings bring in." },
];
const pick = async (searchParams: Params): Promise<Audience> => ((await searchParams).for === "brands" ? "brands" : "creators");

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const audience = await pick(searchParams);
  return {
    title: `What’s new on ugc.community ${audience === "brands" ? "for brands" : "for creators"}`,
    description: TABS.find(tab => tab.audience === audience)!.intro + " Updated every week.",
    // Both tabs are one page for search engines.
    alternates: { canonical: "/changelog" },
  };
}

function Text({ parts }: { parts: Inline[] }) {
  return parts.map((part, i): ReactNode => {
    if (part.type === "strong") return <strong key={i} className="font-semibold text-warm-gray-900">{part.text}</strong>;
    if (part.type === "code") return <code key={i} className="font-mono text-[13px]">{part.text}</code>;
    if (part.type === "link") return <a key={i} href={part.href} className="font-medium text-warm-gray-900 underline underline-offset-2">{part.text}</a>;
    return part.text;
  });
}

export default async function ChangelogPage({ searchParams }: { searchParams: Params }) {
  const audience = await pick(searchParams);
  const weeks = weeksFor(audience, changelogWeeks());
  const tab = (on: boolean) => `inline-flex h-10 items-center rounded-[8px] border px-4 text-sm font-medium ${on ? "border-ink bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-700 hover:border-field-line-strong"}`;

  return <SitePage><main className="mx-auto max-w-3xl">
    <section className="pb-8 pt-6">
      <h1 className="mb-2 text-[clamp(2rem,5vw,3rem)] font-bold leading-[1.08] tracking-[-0.03em]">What’s new</h1>
      <p className="mb-6 text-base text-warm-gray-600">{TABS.find(t => t.audience === audience)!.intro} Updated every week. Subscribers to our Monday emails also get a monthly roundup.</p>
      <nav aria-label="Changelog audience" className="flex flex-wrap gap-2">
        {TABS.map(t => <a key={t.audience} href={t.audience === "creators" ? "/changelog" : "/changelog?for=brands"} aria-current={audience === t.audience ? "page" : undefined} className={tab(audience === t.audience)}>{t.label}</a>)}
      </nav>
    </section>
    {weeks.length === 0
      ? <p className="rounded-[12px] border border-field-line bg-surface p-7 text-sm text-warm-gray-600">Nothing here yet. Check back next week.</p>
      : <ol className="space-y-6 pb-16">
        {weeks.map(week => <li key={week.week} className="rounded-[12px] border border-field-line bg-surface p-6 sm:p-7">
          <h2 id={`week-${week.week}`} className="mb-4 font-mono text-xs uppercase tracking-[0.08em] text-warm-gray-600"><time dateTime={week.week}>{weekLabel(week.week)}</time></h2>
          <ul className="space-y-3.5">
            {week[audience].map((entry, i) => <li key={i} className="text-[15px] leading-[1.6] text-warm-gray-700">
              {entry.title && <strong className="font-semibold text-warm-gray-900">{entry.title} </strong>}<Text parts={entry.body} />
            </li>)}
          </ul>
        </li>)}
      </ol>}
  </main></SitePage>;
}
