"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, LoaderCircle, X } from "lucide-react";
import {
  COMMON_ZONES, DEFAULT_HOURS, STEP, WEEKDAYS, addDays, addMonths, availabilitySchema, clock, dateKey, dayLabel, duration,
  monthGrid, monthName, nextOpening, openDaysCount, parseKey, rangeLabel, rangesFor, shortRange, todayIn, weekdayOf,
  zoneAbbr, zoneCity, type Availability, type DayKind, type Range,
} from "@/lib/job-board/availability";

const card = "rounded-[12px] border border-field-line bg-surface";
const secondary = "inline-flex h-9 items-center justify-center gap-1.5 rounded-[8px] border border-field-line bg-surface px-3 text-[13px] font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50";
const primary = "primary-action inline-flex h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold";
const step = "inline-flex size-10 items-center justify-center rounded-[8px] border border-field-line bg-surface text-warm-gray-900 hover:bg-peach-100 disabled:opacity-40";
const select = "h-10 min-w-0 rounded-[6px] border border-field-line bg-surface px-1.5 text-sm text-warm-gray-900 aria-[invalid=true]:border-[#E5484D] aria-[invalid=true]:ring-[3px] aria-[invalid=true]:ring-[#E5484D]/15";
const BRUSHES: [DayKind | "clear", string][] = [["open", "Open"], ["limited", "Limited"], ["booked", "Booked"], ["away", "Away"], ["clear", "Clear"]];
const KIND_LABEL: Record<DayKind, string> = { open: "Open", limited: "Limited", booked: "Booked", away: "Away" };
const TIMES = Array.from({ length: 1440 / STEP + 1 }, (_, index) => index * STEP);
const ranged = (kind?: DayKind) => kind === "open" || kind === "limited";
const bad = ([start, end]: Range) => end <= start;

function TimeSelect({ value, onChange, label, invalid, className = "" }: { value: number; onChange: (value: number) => void; label: string; invalid?: boolean; className?: string }) {
  return <select aria-label={label} aria-invalid={invalid || undefined} value={value} onChange={e => onChange(Number(e.target.value))} className={`${select} ${className}`}>
    {TIMES.map(time => <option key={time} value={time}>{time === 1440 ? "Midnight" : clock(time)}</option>)}
  </select>;
}

export function AvailabilityEditor({ initial, savedAt, shareUrl, previewHref }: {
  initial: Availability; savedAt: string | null;
  /** The public link, shown when sharing is on. */
  shareUrl: string; previewHref: string;
}) {
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [mode, setMode] = useState<"paint" | "hours">("paint");
  const [brush, setBrush] = useState<DayKind | "clear">("open");
  const [selected, setSelected] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [failure, setFailure] = useState("");
  const [copied, setCopied] = useState(false);
  const painting = useRef(false);
  const today = todayIn(value.timezone);
  const start = parseKey(today);
  const [offset, setOffset] = useState(0);
  const first = addMonths(start.year, start.month, offset), second = addMonths(start.year, start.month, offset + 1);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);

  // A browser's own zone is the best first guess for someone who hasn't saved yet.
  useEffect(() => {
    if (savedAt) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && zone !== initial.timezone) { setValue(current => ({ ...current, timezone: zone })); setSaved(current => ({ ...current, timezone: zone })); }
  }, [savedAt, initial.timezone]);
  useEffect(() => {
    const stop = () => { painting.current = false; };
    window.addEventListener("pointerup", stop); window.addEventListener("pointercancel", stop);
    return () => { window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop); };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const edit = (change: (current: Availability) => Availability) => { setValue(change); if (state !== "saving") setState("idle"); };
  function paint(key: string) {
    if (key < today) return;
    edit(current => {
      const days = { ...current.days }, overrides = { ...current.overrides };
      if (brush === "clear") delete days[key]; else days[key] = brush;
      if (!ranged(days[key])) delete overrides[key];
      return { ...current, days, overrides };
    });
  }
  function pick(key: string) {
    if (mode === "hours") { setSelected(key); return; }
    paint(key);
  }
  const selRanges = selected ? rangesFor(value, selected) : [];
  function setRanges(key: string, list: Range[]) { edit(current => ({ ...current, overrides: { ...current.overrides, [key]: list } })); }
  function weeklyFor(key: string) { edit(current => { const overrides = { ...current.overrides }; delete overrides[key]; return { ...current, overrides }; }); }
  function copyWeek(key: string) {
    const list = rangesFor(value, key);
    const monday = addDays(key, -weekdayOf(key));
    edit(current => {
      const overrides = { ...current.overrides };
      for (let index = 0; index < 7; index++) { const day = addDays(monday, index); if (day > key && ranged(current.days[day])) overrides[day] = list; }
      return { ...current, overrides };
    });
  }
  function fillWeekdays() {
    edit(current => {
      const days = { ...current.days };
      const { days: count } = monthGrid(first.year, first.month);
      for (let day = 1; day <= count; day++) {
        const key = dateKey(first.year, first.month, day);
        if (key >= today && current.weekly[weekdayOf(key)] && !days[key]) days[key] = "open";
      }
      return { ...current, days };
    });
  }

  async function save() {
    const parsed = availabilitySchema.safeParse(value);
    if (!parsed.success) { setFailure(parsed.error.issues[0]?.message || "Check your hours"); setState("failed"); return; }
    setState("saving"); setFailure("");
    try {
      const response = await fetch("/api/job-board/availability", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const result = await response.json().catch(() => ({})) as { error?: string; availability?: Availability };
      if (!response.ok || !result.availability) { setFailure(result.error || ""); setState("failed"); return; }
      setSaved(result.availability); setValue(result.availability); setState("saved");
    } catch { setFailure(""); setState("failed"); }
  }

  const next = nextOpening(value);
  const openCount = openDaysCount(value);
  const zones = useMemo(() => [...new Set([value.timezone, ...COMMON_ZONES])], [value.timezone]);
  const weeklyMinutes = value.weekly.reduce((sum, hours) => sum + (hours && hours[1] > hours[0] ? hours[1] - hours[0] : 0), 0);
  const invalidWeekly = value.weekly.some(hours => hours && bad(hours));
  const invalidDay = selRanges.some(bad);

  function month(year: number, month: number, className = "") {
    const { lead, days } = monthGrid(year, month);
    let open = 0, limited = 0;
    for (let day = 1; day <= days; day++) { const kind = value.days[dateKey(year, month, day)]; if (kind === "open") open++; if (kind === "limited") limited++; }
    return <div key={`${year}-${month}`} className={className}>
      <div className="mb-2.5 flex items-baseline justify-between gap-2"><h2 className="text-[17px]">{monthName(year, month)}</h2><span className="font-mono text-xs text-warm-gray-600">{open} open{limited ? ` · ${limited} limited` : ""}</span></div>
      <div className="grid grid-cols-7 gap-1 sm:gap-[5px]" onPointerLeave={() => { painting.current = false; }}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(name => <span key={name} aria-hidden="true" className="pb-1.5 text-center text-xs text-warm-gray-600"><span className="sm:hidden">{name.charAt(0)}</span><span className="max-sm:hidden">{name}</span></span>)}
        {Array.from({ length: lead }, (_, index) => <span key={`blank-${index}`} />)}
        {Array.from({ length: days }, (_, index) => {
          const key = dateKey(year, month, index + 1), kind = value.days[key], past = key < today;
          const list = ranged(kind) ? rangesFor(value, key) : [];
          const label = `${dayLabel(key)}: ${past ? "past" : kind ? KIND_LABEL[kind] : "not set"}${list.length ? `, ${list.map(rangeLabel).join(" and ")}` : ""}`;
          return <button key={key} type="button" disabled={past} aria-label={label} aria-pressed={mode === "hours" ? selected === key : undefined}
            onPointerDown={event => { if (mode !== "paint" || past) return; event.preventDefault(); painting.current = true; paint(key); }}
            onPointerEnter={() => { if (painting.current && mode === "paint") paint(key); }}
            onClick={event => { if (event.detail === 0 || mode === "hours") pick(key); }}
            className={`avail-day ${!past && kind ? `avail-${kind}` : ""} ${key === today ? "avail-today" : ""} ${!past && ranged(kind) && value.overrides[key] ? "avail-custom" : ""} ${mode === "hours" && selected === key ? "avail-sel" : ""}`}>
            <span>{index + 1}</span><span className="h">{list.length ? `${shortRange(list[0])}${list.length > 1 ? ` +${list.length - 1}` : ""}` : ""}</span>
          </button>;
        })}
      </div>
    </div>;
  }

  return <div>
    <div className="mb-5 mt-1.5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="mb-1.5 text-[clamp(1.9rem,4vw,2.25rem)] leading-[1.05] tracking-[-0.035em]">Your availability</h1>
        <p className="text-[15px] text-warm-gray-600">Paint the days you can take work, then set the hours. {value.convert ? "Brands see them in their own time zone." : "Brands see them in your time zone."}</p>
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" className={step} aria-label="Earlier months" disabled={offset <= 0} onClick={() => setOffset(offset - 1)}><ChevronLeft size={16} aria-hidden="true" /></button>
        <span className="min-w-[150px] text-center font-mono text-sm"><span className="sm:hidden">{monthName(first.year, first.month, "short")}</span><span className="max-sm:hidden">{monthName(first.year, first.month, "short")} – {monthName(second.year, second.month, "short")}</span></span>
        <button type="button" className={step} aria-label="Later months" disabled={offset >= 10} onClick={() => setOffset(offset + 1)}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>
    </div>

    <div className="flex flex-wrap items-start gap-6">
      <section aria-label="Calendar" className={`${card} min-w-0 flex-[999_1_640px] px-4 py-5 sm:px-[22px]`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Mode" className="inline-flex gap-0.5 rounded-[10px] bg-[#F4EFEC] p-[3px] dark:bg-[#2A2320]">
            {([["paint", "Paint days"], ["hours", "Set hours"]] as const).map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={mode === id} onClick={() => { setMode(id); if (id === "hours" && !selected) setSelected(next?.key || null); }} className={`h-9 rounded-[8px] px-3.5 text-sm ${mode === id ? "bg-surface font-semibold text-warm-gray-900 shadow-[0_1px_3px_rgba(26,22,20,.15)]" : "text-warm-gray-600"}`}>{name}</button>)}
          </div>
          <span className="font-mono text-xs text-warm-gray-600">All times {zoneAbbr(value.timezone)} · {zoneCity(value.timezone)}</span>
        </div>
        {mode === "paint" ? <div role="radiogroup" aria-label="Brush" className="mb-4 flex flex-wrap gap-2">
          {BRUSHES.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={brush === id} onClick={() => setBrush(id)} className={`inline-flex h-10 items-center gap-2 rounded-full border bg-surface px-3.5 text-sm ${brush === id ? "border-warm-gray-900 ring-1 ring-warm-gray-900" : "border-field-line"}`}><span aria-hidden="true" className={`avail-sw ${id === "clear" ? "" : `avail-${id}`}`} />{name}</button>)}
        </div> : <p className="mb-4 text-sm text-warm-gray-600">Tap a day to change its hours. A dot marks days with their own hours instead of your weekly hours.</p>}

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-7">
          {month(first.year, first.month)}
          {month(second.year, second.month, "max-sm:hidden")}
        </div>

        {mode === "hours" && <div className="mt-5 rounded-[12px] border border-warm-gray-900 bg-warm-white px-5 py-[18px]">
          {!selected ? <p className="text-sm text-warm-gray-600">Pick a day to set its hours.</p> : <>
            <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-x-3.5 gap-y-2">
              <h3 className="text-lg">{dayLabel(selected)}{value.days[selected] ? ` · ${KIND_LABEL[value.days[selected]!]}` : ""}</h3>
              <span className="text-[13px] text-warm-gray-600">{ranged(value.days[selected]) ? value.overrides[selected] ? "Its own hours" : "Using your weekly hours" : ""}</span>
            </div>
            {selected < today ? <p className="text-sm text-warm-gray-600">Past days can’t change.</p>
              : !ranged(value.days[selected]) ? <p className="text-sm text-warm-gray-600">Paint this day Open or Limited to give it hours.</p>
              : <>
                <div className="flex flex-col gap-2.5">{selRanges.map((hours, index) => <div key={index}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-10 font-mono text-xs text-warm-gray-600">From</span>
                    <TimeSelect label={`Start of hours ${index + 1}`} value={hours[0]} onChange={time => setRanges(selected, selRanges.map((item, at) => at === index ? [time, item[1]] : item))} />
                    <span className="text-warm-gray-600">to</span>
                    <TimeSelect label={`End of hours ${index + 1}`} value={hours[1]} invalid={bad(hours)} onChange={time => setRanges(selected, selRanges.map((item, at) => at === index ? [item[0], time] : item))} />
                    <span className="font-mono text-xs text-warm-gray-600">{duration(hours)}</span>
                    {selRanges.length > 1 && <button type="button" aria-label={`Remove hours ${index + 1}`} onClick={() => setRanges(selected, selRanges.filter((_, at) => at !== index))} className="inline-flex size-9 items-center justify-center rounded-[8px] text-warm-gray-500 hover:bg-peach-100 hover:text-warm-gray-900"><X size={16} aria-hidden="true" /></button>}
                  </div>
                  {bad(hours) && <p role="alert" className="ml-12 mt-1 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]">End time must be after the start time.</p>}
                </div>)}</div>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <button type="button" className={secondary} disabled={selRanges.length >= 4} onClick={() => { const last = selRanges[selRanges.length - 1]; const from = Math.min(last ? last[1] + 60 : DEFAULT_HOURS[0], 1380); setRanges(selected, [...selRanges, [from, Math.min(from + 120, 1440)]]); }}>+ Add hours</button>
                  {value.overrides[selected] && <button type="button" className={secondary} onClick={() => weeklyFor(selected)}>Use my weekly hours</button>}
                  <button type="button" className={secondary} disabled={invalidDay} onClick={() => copyWeek(selected)}>Copy to the rest of this week</button>
                </div>
              </>}
          </>}
        </div>}

        {mode === "paint" && <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-field-line pt-4 text-[13px] text-warm-gray-600">
          <span className="font-medium text-warm-gray-900">Quick fill</span>
          <button type="button" className={secondary} onClick={fillWeekdays}>Open every working day in {monthName(first.year, first.month).split(" ")[0]}</button>
          <button type="button" className={secondary} disabled={!dirty} onClick={() => setValue(saved)}>Reset to saved</button>
          <span>Today is ringed. Past days can’t change.</span>
        </div>}
      </section>

      <aside className="flex w-full min-w-0 flex-[1_1_340px] flex-col gap-4 md:max-w-[420px]">
        <section aria-label="Next opening" className={`${card} bg-[linear-gradient(160deg,var(--color-surface)_50%,#FFF1EA_100%)] px-[22px] py-5 dark:bg-none`}>
          <p className="text-[13px] text-warm-gray-600">Next opening</p>
          <p className="mb-0.5 mt-1 text-[28px] font-semibold tracking-[-0.03em]">{next ? dayLabel(next.key) : "Nothing open yet"}</p>
          {next && <p className="mb-1.5 font-mono text-sm">{next.ranges.map(rangeLabel).join(", ")} {zoneAbbr(value.timezone)}</p>}
          <p className="text-sm text-warm-gray-600">{openCount ? `${openCount} open or limited ${openCount === 1 ? "day" : "days"} ahead · ${value.capacity} ${value.capacity === 1 ? "project" : "projects"} a month` : "Paint some days Open so brands know when to reach you."}</p>
        </section>

        <section className={`${card} flex flex-col gap-3 px-[22px] py-5`}>
          <label className="block text-sm font-medium">Time zone
            <select value={value.timezone} onChange={e => edit(current => ({ ...current, timezone: e.target.value }))} className={`${select} mt-1.5 block h-[42px] w-full text-[15px]`}>
              {zones.map(zone => <option key={zone} value={zone}>{zoneCity(zone)} — {zoneAbbr(zone)}</option>)}
            </select>
          </label>
          <p className="-mt-1.5 text-[13px] text-warm-gray-600">Your hours are in this zone. Changing it keeps the same clock times.</p>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input type="checkbox" checked={value.convert} onChange={e => edit(current => ({ ...current, convert: e.target.checked }))} className="mt-px size-[18px] shrink-0 accent-[#E0457B]" />
            <span>Show brands my hours in their own time zone<span className="block text-[13px] text-warm-gray-600">They can still switch to yours.</span></span>
          </label>
        </section>

        <section aria-labelledby="weekly-heading" className={`${card} px-[22px] py-5`}>
          <div className="mb-3 flex items-baseline justify-between"><h2 id="weekly-heading" className="text-[15px]">Weekly hours</h2><span className="font-mono text-xs text-warm-gray-600">{Math.round(weeklyMinutes / 60)}h a week</span></div>
          <div className="flex flex-col gap-2">{value.weekly.map((hours, index) => <div key={WEEKDAYS[index]}>
            <div className="flex min-h-10 items-center gap-2">
              <button type="button" aria-pressed={Boolean(hours)} aria-label={`${WEEKDAYS[index]}: ${hours ? "working" : "away"}`} onClick={() => edit(current => ({ ...current, weekly: current.weekly.map((item, at) => at === index ? item ? null : DEFAULT_HOURS : item) }))}
                className={`h-9 w-12 shrink-0 rounded-[8px] border text-[13px] font-medium ${hours ? "border-warm-gray-900 bg-ink text-on-ink" : "border-field-line bg-surface text-warm-gray-600"}`}>{WEEKDAYS[index].slice(0, 3)}</button>
              {hours ? <>
                <TimeSelect className="flex-1" label={`${WEEKDAYS[index]} start`} value={hours[0]} onChange={time => edit(current => ({ ...current, weekly: current.weekly.map((item, at) => at === index ? [time, hours[1]] : item) }))} />
                <span className="text-[13px] text-warm-gray-600">–</span>
                <TimeSelect className="flex-1" label={`${WEEKDAYS[index]} end`} value={hours[1]} invalid={bad(hours)} onChange={time => edit(current => ({ ...current, weekly: current.weekly.map((item, at) => at === index ? [hours[0], time] : item) }))} />
              </> : <span className="flex-1 text-sm text-[#857A70]">Away</span>}
            </div>
          </div>)}</div>
          {invalidWeekly ? <p role="alert" className="mt-2.5 text-[13px] text-[#C4262F] dark:text-[#FF8A8F]">End time must be after the start time.</p>
            : <p className="mt-2.5 text-[13px] text-warm-gray-600">Open days use these hours unless you give a day its own.</p>}
        </section>

        <section className={`${card} flex flex-col gap-4 px-[22px] py-5`}>
          <div className="flex items-center justify-between gap-3">
            <span><span className="block text-sm font-medium">Projects per month</span><span className="block text-[13px] text-warm-gray-600">Shown to brands with your calendar</span></span>
            <span className="flex items-center gap-2">
              <button type="button" className={step} aria-label="Fewer projects" disabled={value.capacity <= 1} onClick={() => edit(current => ({ ...current, capacity: current.capacity - 1 }))}>−</button>
              <span aria-live="polite" className="w-6 text-center font-mono text-lg">{value.capacity}</span>
              <button type="button" className={step} aria-label="More projects" disabled={value.capacity >= 30} onClick={() => edit(current => ({ ...current, capacity: current.capacity + 1 }))}>+</button>
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-field-line pt-3.5">
            <span><span className="block text-sm font-medium">Share my calendar</span><span className="block text-[13px] text-warm-gray-600">On your profile, at its own link, and in our weekly email to brands when you’re in the directory</span></span>
            <button type="button" role="switch" aria-checked={value.shared} aria-label="Share my calendar" onClick={() => edit(current => ({ ...current, shared: !current.shared }))} className={`relative h-6 w-10 shrink-0 rounded-full ${value.shared ? "bg-[#E0457B]" : "bg-[#D9CFC9] dark:bg-[#4A403A]"}`}><span className={`absolute top-[3px] size-[18px] rounded-full bg-white transition-[left] ${value.shared ? "left-[19px]" : "left-[3px]"}`} /></button>
          </div>
          {value.shared && <>
            <div className="flex items-center gap-2">
              <span className="flex h-10 min-w-0 flex-1 items-center overflow-hidden text-ellipsis whitespace-nowrap rounded-[6px] border border-field-line bg-warm-white px-2.5 font-mono text-xs">{shareUrl.replace(/^https?:\/\//, "")}</span>
              <button type="button" className={`${secondary} h-10`} onClick={() => navigator.clipboard?.writeText(shareUrl).then(() => setCopied(true), () => {})}>{copied ? <><Check size={14} aria-hidden="true" />Copied</> : <><Copy size={14} aria-hidden="true" />Copy</>}</button>
            </div>
            {saved.shared ? <Link href={previewHref} className="text-sm text-[#C4265F] underline underline-offset-4 dark:text-[#FF8FB0]">Preview what brands see</Link>
              : <p className="text-[13px] text-warm-gray-600">The link works once you save.</p>}
          </>}
        </section>
      </aside>
    </div>

    <div className={`${card} mt-5 overflow-hidden ${dirty || state === "failed" ? "sticky bottom-3 z-10 shadow-[0_8px_24px_-16px_rgba(26,22,20,.35)]" : ""}`}>
      {state === "failed" && <p role="alert" className="border-b border-[#F5C2C4] bg-[#FFF5F5] px-[18px] py-3 text-sm text-[#A51D26] dark:border-[#5A2A2D] dark:bg-[#2A1517] dark:text-[#FF8A8F]">{failure || "We couldn’t save your availability. Your changes are still here. Please try again."}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3.5">
        <span role="status" className={`text-[13px] ${state === "saved" && !dirty ? "text-[#0F6B33] dark:text-[#8FE0B5]" : "text-warm-gray-600"}`}>
          {state === "saving" ? "Saving…" : state === "saved" && !dirty ? `Saved. ${saved.shared ? "Brands can see your calendar." : "Only you can see it."}` : dirty ? "Unsaved changes" : savedAt ? "All changes saved" : "Not saved yet"}
        </span>
        <span className="flex gap-2">
          <button type="button" className={`${secondary} h-11 px-4 text-sm`} disabled={!dirty || state === "saving"} onClick={() => { setValue(saved); setState("idle"); }}>Discard</button>
          <button type="button" className={primary} disabled={state === "saving" || invalidWeekly || Object.values(value.overrides).some(list => list.some(bad))} onClick={save}>
            {state === "saving" ? <><LoaderCircle size={16} aria-hidden="true" className="motion-safe:animate-spin" />Saving…</> : state === "failed" ? "Try again" : "Save availability"}
          </button>
        </span>
      </div>
    </div>
  </div>;
}
