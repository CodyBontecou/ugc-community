import Link from "next/link";
import type { CreatorAnalytics } from "@/lib/analytics/creator-report";
import { BarRows, bestDay, DayBars, formatCount, formatDay, GhostBars, PeriodNav, reportCard, sourceLabel, Trend } from "./report-parts";
import { CopyLink, MakeSearchable } from "./creator-report-actions";

const secondary = "inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";
const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";
const views = (n: number) => `${formatCount(n)} ${n === 1 ? "view" : "views"}`;
const href = (days: number) => `?days=${days}`;

function Heading({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return <div className="min-w-0"><h1 data-testid="creator-analytics-heading" className="mb-1.5 text-[30px] leading-[1.1] tracking-[-0.035em] sm:text-[34px]">{title}</h1><p className="text-[15px] text-warm-gray-600">{children}</p></div>;
}
function Empty({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return <section className={`${reportCard} flex flex-wrap items-center gap-7 p-6 sm:p-7`}>
    <GhostBars />
    <div className="min-w-0 flex-[1_1_300px]"><h2 className="mb-1.5 text-xl">{title}</h2><p className="mb-4 max-w-[640px] text-sm text-warm-gray-600">{body}</p>{children}</div>
  </section>;
}

/** No saved profile yet, or one hidden from the directory: nothing public to count. */
export function CreatorAnalyticsLocked({ hasProfile }: { hasProfile: boolean }) {
  return <div className="space-y-6" data-testid="creator-analytics-locked">
    <Heading title="Analytics">See how people find and view your profile.</Heading>
    {hasProfile ? <Empty title="Your profile is hidden from search" body="List it in the creator directory and brands can find you and invite you to their jobs. Search engines like Google can show it too. Your email stays private. We count views of your public profile from then on.">
      <MakeSearchable className={primary} />
    </Empty> : <Empty title="Create your profile first" body="Add your details and work links, and let brands search for you. We count views of your public profile from then on.">
      <Link href="/apply-profile" className={primary}>Set up profile</Link>
    </Empty>}
    <p className="text-xs text-warm-gray-600">Your applications still show on <Link href="/dashboard" className="underline underline-offset-[3px]">your dashboard</Link>.</p>
  </div>;
}

export function CreatorReportView({ report, profileUrl, profilePath }: { report: CreatorAnalytics; profileUrl: string; profilePath: string }) {
  const { views: v, comparable, countedSince, applications, invites } = report, days = v.days;
  const since = countedSince ? ` Counted since ${formatDay(countedSince)}.` : "";
  const footnote = <p className="text-xs leading-relaxed text-warm-gray-600">Counts visitors who allow analytics, so the real number is higher. Your own visits aren’t counted. Visits are anonymous: we can’t show who looked, and one person can visit more than once. Links sent with your applications aren’t included. Activity is kept for 90 days. “Seen” means the brand opened your application on ugc.community; many read it by email instead, which we can’t see.</p>;
  if (!v.views) return <div className="space-y-6" data-testid="creator-analytics">
    <div className="flex flex-wrap items-end justify-between gap-4"><Heading title={`No views in the last ${days} days`}>Your profile is listed in the creator directory.{since}</Heading><PeriodNav days={days} href={href} /></div>
    <Empty title="Share your profile to get views" body="Put your link in your bio and in pitches. Views show up here soon after someone opens your page.">
      <div className="flex flex-wrap items-center gap-2"><CopyLink url={profileUrl} className={primary} label="Copy profile link" /><Link href={profilePath} className={secondary}>View your profile</Link></div>
    </Empty>
    {footnote}
  </div>;
  const daily = v.daily.map(d => ({ day: d.day, value: d.views })), best = bestDay(daily);
  const change = comparable && v.previous.views ? Math.round((v.views - v.previous.views) / v.previous.views * 100) : 0;
  const quiet = "block font-mono text-xs leading-snug text-warm-gray-600";
  const trend = (now: number, before: number) => comparable ? <Trend now={now} before={before} days={days} /> : <span className={quiet}>Last {days} days</span>;
  const stats = [
    { label: "Profile views", value: v.views, sub: trend(v.views, v.previous.views) },
    { label: "Visits", value: v.visitors, sub: trend(v.visitors, v.previous.visitors) },
    { label: "Applications sent", value: applications.current, sub: applications.seen ? <span className={quiet}>{formatCount(applications.seen)} seen by the brand</span> : <Trend now={applications.current} before={applications.previous} days={days} /> },
    { label: "Brand invites", value: invites.current, sub: <Trend now={invites.current} before={invites.previous} days={days} /> },
  ];
  return <div className="min-w-0 space-y-4" data-testid="creator-analytics">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <Heading title={<>{formatCount(v.views)} profile {v.views === 1 ? "view" : "views"}</>}>Last {days} days{change ? `, ${change > 0 ? "up" : "down"} ${Math.abs(change)}% on the ${days} days before` : ""}.{since}</Heading>
      <PeriodNav days={days} href={href} />
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map((stat, index) => <section key={stat.label} className={`${reportCard} min-w-0 p-4 sm:px-5 sm:py-[18px] ${index ? "" : "border-ink"}`}>
      <h2 className="text-[13px] font-medium tracking-normal text-warm-gray-600">{stat.label}</h2>
      <p className="my-1.5 font-mono text-[30px] font-medium leading-[1.3] tracking-[-0.02em]">{formatCount(stat.value)}</p>
      {stat.sub}
    </section>)}</div>
    <div className="flex flex-wrap gap-4">
      <section className={`${reportCard} min-w-0 flex-[999_1_560px] px-[22px] py-5`}>
        <div className="mb-[18px] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 className="text-[17px]">Views per day</h2>{best && <p className="text-[13px] text-warm-gray-600">Best day: {formatDay(best.day)}, {views(best.value)}</p>}</div>
        <DayBars daily={daily} label={`Profile views per day over the last ${days} days.${best ? ` Most on ${formatDay(best.day)}: ${formatCount(best.value)}.` : ""}`} />
      </section>
      <section className={`${reportCard} min-w-0 flex-[1_1_340px] px-[22px] py-5`}>
        <h2 className="mb-0.5 text-[17px]">How people found you</h2><p className="mb-4 text-xs text-warm-gray-600">Visits by source</p>
        <BarRows rows={v.sources.slice(0, 7).map(row => ({ label: sourceLabel(row.label), value: row.sessions }))} />
      </section>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={`${reportCard} min-w-0 px-[22px] py-5`}>
        <h2 className="mb-0.5 text-[17px]">What they looked at</h2><p className="mb-4 text-xs text-warm-gray-600">Views by page</p>
        <BarRows rows={[{ label: "Profile", value: v.pages.profile }, { label: "Media kit", value: v.pages.kit }, { label: "Availability", value: v.pages.availability }].sort((a, b) => b.value - a.value)} />
      </section>
      <section className={`${reportCard} min-w-0 px-[22px] py-5`}>
        <h2 className="mb-0.5 text-[17px]">Get more views</h2><p className="mb-4 text-xs text-warm-gray-600">Put this link in your bio and in pitches. Visits from it show up here.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={profilePath} className="flex h-11 min-w-0 flex-[1_1_200px] items-center rounded-[8px] border border-field-line bg-warm-white px-3 font-mono text-xs underline-offset-4 hover:underline sm:text-[13px]"><span className="truncate">{profileUrl.replace(/^https?:\/\//, "")}</span></Link>
          <CopyLink url={profileUrl} className={secondary} />
        </div>
      </section>
    </div>
    <details className={`${reportCard} px-[22px] py-4`}>
      <summary className="min-h-7 cursor-pointer text-[15px] font-semibold">Daily totals table</summary>
      <p className="mt-2.5 text-[13px] text-warm-gray-600">Puerto Rico calendar days. The first and last day may be partial.</p>
      <table className="mt-3 w-full border-collapse text-sm"><thead><tr className="text-xs text-warm-gray-500"><th scope="col" className="py-2 text-left font-medium">Date</th><th scope="col" className="py-2 text-right font-medium">Views</th></tr></thead>
        <tbody>{daily.map(d => <tr key={d.day} className="border-t border-field-line"><th scope="row" className="py-2 text-left font-mono font-normal">{d.day}</th><td className="py-2 text-right font-mono">{formatCount(d.value)}</td></tr>)}</tbody></table>
    </details>
    {footnote}
  </div>;
}

/** The strip on the creator dashboard. Shown only to listed creators. */
export function ProfileViewsCard({ report }: { report: Pick<CreatorAnalytics, "views" | "comparable"> }) {
  const { views: v, comparable } = report, daily = v.daily.map(d => ({ day: d.day, value: d.views }));
  return <section aria-labelledby="profile-views" data-testid="profile-views-card" className={`${reportCard} mb-6 flex flex-wrap items-center gap-x-8 gap-y-4 px-[22px] py-5 sm:px-6`}>
    <div><h2 id="profile-views" className="text-[13px] font-medium tracking-normal text-warm-gray-600">Profile views, last {v.days} days</h2>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3"><span className="font-mono text-[30px] font-medium leading-[1.3] tracking-[-0.02em]">{formatCount(v.views)}</span>{comparable && v.previous.views ? <Trend now={v.views} before={v.previous.views} days={v.days} /> : null}</p></div>
    {v.views ? <div className="min-w-0 flex-[1_1_240px]"><DayBars daily={daily} axis={false} className="h-14" label={`Profile views per day over the last ${v.days} days.`} /></div>
      : <p className="min-w-0 flex-[1_1_240px] text-sm text-warm-gray-600">Share your profile link to get your first views.</p>}
    <Link href="/dashboard/analytics" className={secondary}>See analytics</Link>
  </section>;
}
