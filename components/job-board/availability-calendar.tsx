"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import {
  addMonths, dateKey, dayLabel, monthGrid, monthName, parseKey, rangeLabel, shiftRange, shortRange, todayIn, zoneAbbr, zoneCity, zoneGap,
  type PublicAvailability, type Range,
} from "@/lib/job-board/availability";
import { firstName } from "./creator-display";
import { CreatorAvatar } from "./creator-identity";
import { accentVars, type PublicBrand } from "@/lib/job-board/profile-brand-shared";

const card = "rounded-[12px] border border-field-line bg-surface";
const secondary = "inline-flex h-11 items-center justify-center gap-1.5 rounded-[8px] border border-field-line bg-surface px-4 text-sm font-medium text-warm-gray-900 hover:bg-peach-100";
const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";

/** A creator's shared calendar, read-only (redesign: AvailabilityShared). Booked and away arrive already merged into "unavailable". */
export function AvailabilityCalendar({ name, headline, availability, profileHref, brand }: { name: string; headline: string; availability: PublicAvailability; profileHref: string; brand?: PublicBrand | null }) {
  const theirZone = availability.timezone;
  const first = firstName(name);
  // The viewer's zone is only known in the browser; until then, and when it matches, everything reads in the creator's.
  const [viewerZone, setViewerZone] = useState<string | null>(null);
  const [view, setView] = useState<"mine" | "theirs">("theirs");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || zone === theirZone || zoneGap(zone, theirZone) === null) return;
    setViewerZone(zone);
    if (availability.convert) setView("mine");
  }, [theirZone, availability.convert]);

  const zone = view === "mine" && viewerZone ? viewerZone : theirZone;
  const show = (key: string, hours: Range) => shiftRange(key, hours, theirZone, zone);
  const today = todayIn(theirZone);
  const start = parseKey(today);
  const months = [0, 1].map(count => addMonths(start.year, start.month, count));
  const next = availability.next;
  const nextHours = next ? next.ranges.map(hours => rangeLabel(show(next.key, hours))).join(", ") : "";
  const other = next && viewerZone ? next.ranges.map(hours => rangeLabel(view === "mine" ? hours : shiftRange(next.key, hours, theirZone, viewerZone))).join(", ") : "";
  const updated = new Date(availability.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: theirZone });
  const gap = viewerZone ? zoneGap(viewerZone, theirZone) : null;

  return <div className="flex flex-wrap items-start gap-7">
    <section className="flex w-full min-w-0 flex-[1_1_320px] flex-col gap-4 md:max-w-[380px]">
      <div className="flex items-center gap-3.5">
        <span style={accentVars(brand?.accent ?? null)}><CreatorAvatar name={name} brand={brand} className="size-14 text-xl" /></span>
        <span className="min-w-0 [overflow-wrap:anywhere]"><Link href={profileHref} className="block text-lg font-semibold hover:underline">{name}</Link><span className="block text-sm text-warm-gray-600">{headline}</span></span>
      </div>
      <div className={`${card} bg-[linear-gradient(160deg,var(--color-surface)_45%,#FFF1EA_100%)] p-[22px] dark:bg-none`}>
        <p className="text-[13px] text-warm-gray-600">Next opening</p>
        <h1 className="mb-1.5 mt-1 text-[clamp(2.25rem,5vw,2.75rem)] leading-none tracking-[-0.035em]">{next ? dayLabel(next.key) : "Fully booked"}</h1>
        {next ? <>
          <p className="mb-1 font-mono text-[15px] font-medium">{nextHours} {zoneAbbr(zone)}</p>
          {viewerZone && <p className="mb-[18px] text-[13px] text-warm-gray-600">{view === "mine" ? `That’s ${other} for ${first} in ${zoneCity(theirZone)} (${zoneAbbr(theirZone)}).` : `That’s ${other} for you in ${zoneCity(viewerZone)} (${zoneAbbr(viewerZone)}).`}</p>}
        </> : <p className="mb-[18px] text-sm text-warm-gray-600">{first} has no open days in the next three months.</p>}
        <dl className="mt-3 grid grid-cols-2 gap-3.5 text-sm">
          <div><dt className="text-xs text-warm-gray-600">Takes on</dt><dd className="mt-0.5 font-mono">{availability.capacity} {availability.capacity === 1 ? "project" : "projects"} / month</dd></div>
          <div><dt className="text-xs text-warm-gray-600">{first}’s time zone</dt><dd className="mt-0.5">{zoneCity(theirZone)} ({zoneAbbr(theirZone)})</dd></div>
        </dl>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/post-job" className={primary}>Post a job for {first}</Link>
        <button type="button" className={secondary} onClick={() => navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true), () => {})}>{copied ? <><Check size={14} aria-hidden="true" />Copied</> : <><Copy size={14} aria-hidden="true" />Copy link</>}</button>
      </div>
      <p className="text-[13px] text-warm-gray-600">Updated {updated}. Dates are {first}’s estimate, not a booking.</p>
    </section>

    <section aria-label="Availability calendar" className={`${card} min-w-0 flex-[999_1_600px] px-4 py-5 sm:px-[22px]`}>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        {viewerZone ? <div role="radiogroup" aria-label="Show times in" className="inline-flex gap-0.5 rounded-[10px] bg-[#F4EFEC] p-[3px] dark:bg-[#262626]">
          {([["mine", `Your time (${zoneAbbr(viewerZone)})`], ["theirs", `${first}’s time (${zoneAbbr(theirZone)})`]] as const).map(([id, label]) => <button key={id} type="button" role="radio" aria-checked={view === id} onClick={() => setView(id)} className={`h-9 rounded-[8px] px-3.5 text-sm ${view === id ? "bg-surface font-semibold text-warm-gray-900 shadow-[0_1px_3px_rgba(26,22,20,.15)]" : "text-warm-gray-600"}`}>{label}</button>)}
        </div> : <span className="font-mono text-xs text-warm-gray-600">All times {zoneAbbr(theirZone)} · {zoneCity(theirZone)}</span>}
        {viewerZone && <span className="text-[13px] text-warm-gray-600">{view === "mine" ? `Shown in ${zoneCity(viewerZone)} time${gap ? `, ${gap} ${first}` : ""}.` : `Shown in ${first}’s time, ${zoneCity(theirZone)}.`}</span>}
      </div>
      <div className="mb-[18px] flex flex-wrap gap-3.5 text-[13px] text-warm-gray-600">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="avail-sw avail-open" />Open</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="avail-sw avail-limited" />Limited: small jobs only</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="avail-sw avail-un" />Unavailable</span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-7">
        {months.map(({ year, month }) => {
          const { lead, days } = monthGrid(year, month);
          return <div key={`${year}-${month}`}>
            <h2 className="mb-2.5 text-[17px]">{monthName(year, month)}</h2>
            <div className="grid grid-cols-7 gap-1 sm:gap-[5px]">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(day => <span key={day} aria-hidden="true" className="pb-1.5 text-center text-xs text-warm-gray-600"><span className="sm:hidden">{day.charAt(0)}</span><span className="max-sm:hidden">{day}</span></span>)}
              {Array.from({ length: lead }, (_, blank) => <span key={`blank-${blank}`} />)}
              {Array.from({ length: days }, (_, dayIndex) => {
                const key = dateKey(year, month, dayIndex + 1), past = key < today, kind = past ? null : availability.days[key];
                const hours = kind ? (availability.hours[key] || []).map(range => show(key, range)) : [];
                const label = `${dayLabel(key)}: ${past ? "past" : kind || "unavailable"}${hours.length ? `, ${hours.map(rangeLabel).join(" and ")} ${zoneAbbr(zone)}` : ""}`;
                return <span key={key} role="img" aria-label={label} className={`avail-day ${past ? "is-past" : kind ? `avail-${kind}` : "avail-un"} ${key === today ? "avail-today" : ""}`}>
                  <span aria-hidden="true">{dayIndex + 1}</span><span aria-hidden="true" className="h">{hours.length ? `${shortRange(hours[0])}${hours.length > 1 ? ` +${hours.length - 1}` : ""}` : ""}</span>
                </span>;
              })}
            </div>
          </div>;
        })}
      </div>
    </section>
  </div>;
}
