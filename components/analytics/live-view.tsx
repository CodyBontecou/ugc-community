"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { changedKeys, dropSeen, hourOf, markSeen, trackChanges, type Change, type LiveVisitor } from "@/lib/analytics/live-snapshot.mjs";
import { LIVE_REFRESH_MS, LIVE_TIME_ZONE, type LiveSnapshot } from "@/lib/analytics/live-view";

const panel = "rounded-2xl border border-warm-gray-200 bg-surface p-4 sm:p-6";
const quiet = "text-xs text-warm-gray-500";
const number = (n: number) => new Intl.NumberFormat("en-US").format(n);
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: LIVE_TIME_ZONE, hour: "numeric", minute: "2-digit" });
const dayClock = (iso: string, now: string) => {
  const day = (i: string) => new Date(i).toLocaleDateString("en-CA", { timeZone: LIVE_TIME_ZONE });
  return day(iso) === day(now) ? clock(iso) : `${new Date(iso).toLocaleDateString("en-US", { timeZone: LIVE_TIME_ZONE, month: "short", day: "numeric" })} ${clock(iso)}`;
};
function ago(iso: string, now: string) {
  const minutes = Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}
const duration = (seconds: number) => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
const recent = (now: string) => (item: { at: string }) => Date.parse(now) - Date.parse(item.at) < 48 * 3600_000;

/** A ✦ for rows that are new since the page was opened (or last cleared). */
function New({ on }: { on: boolean }) {
  return on ? <span className="me-1 font-semibold text-warm-gray-900" title="New since you opened this tab"><span aria-hidden>✦</span><span className="sr-only">New: </span></span> : null;
}

function Section({ id, title, note, count, children }: { id: string; title: string; note?: string; count?: number; children: React.ReactNode }) {
  return <section id={id} aria-labelledby={`${id}-title`} className={`${panel} scroll-mt-24`}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 id={`${id}-title`} className="text-xl font-semibold">{title}{count !== undefined && <span className="ms-2 text-base font-normal tabular-nums text-warm-gray-500">{number(count)}</span>}</h3>
      {note && <p className={quiet}>{note}</p>}
    </div>
    <div className="mt-4">{children}</div>
  </section>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-warm-gray-500">{children}</p>;
}

function Tile({ label, today, yday }: { label: string; today: number; yday: number }) {
  const diff = today - yday;
  return <div className="rounded-2xl border border-warm-gray-200 bg-surface p-4">
    <p className="text-sm text-warm-gray-600">{label}</p>
    <p className="mt-2 text-3xl font-semibold tabular-nums">{number(today)}</p>
    <p className={`mt-1 ${quiet}`}>{diff === 0 ? "same as" : diff > 0 ? `+${number(diff)} vs` : `${number(diff)} vs`} {number(yday)} yesterday by now</p>
  </div>;
}

/** Visitors by the hour their session started; hours still ahead today are left blank. */
function Hourly({ hourly, at }: { hourly: number[]; at: string }) {
  const nowHour = hourOf(at, LIVE_TIME_ZONE);
  const max = Math.max(1, ...hourly);
  const label = (h: number) => `${h % 12 || 12}${h < 12 ? "a" : "p"}`;
  return <section aria-labelledby="live-hourly" className={panel}>
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 id="live-hourly" className="text-xl font-semibold">Visitors by hour</h3><p className={quiet}>Sessions started · Puerto Rico time</p></div>
    <div className="mt-6 grid h-32 grid-cols-24 items-end gap-[2px]" role="img" aria-label={`Visitors by hour today: ${hourly.slice(0, nowHour + 1).map((n, h) => `${label(h)} ${n}`).join(", ")}`}>
      {hourly.map((n, h) => <div key={h} className="group relative flex h-full items-end">
        <div className={`w-full rounded-t-[4px] ${h > nowHour ? "" : n ? "bg-ink" : "bg-warm-gray-200"}`} style={{ height: h > nowHour ? 0 : `${Math.max(n ? 6 : 2, n / max * 100)}%` }} />
        {h <= nowHour && <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-warm-gray-900 px-2 py-1 text-xs text-white group-hover:block dark:bg-[#EDEDED] dark:text-[#0A0A0A]">{label(h)} · {n} visitor{n === 1 ? "" : "s"}</span>}
      </div>)}
    </div>
    <div className="mt-2 grid grid-cols-4 text-xs text-warm-gray-500" aria-hidden><span>12a</span><span>6a</span><span>12p</span><span>6p</span></div>
  </section>;
}

function Bars({ title, rows }: { title: string; rows: { key: string; n: number }[] }) {
  const max = Math.max(1, ...rows.map(r => r.n));
  return <section className={panel}><h3 className="text-base font-semibold">{title}</h3>
    {rows.length ? <ul className="mt-3 space-y-2">{rows.slice(0, 6).map(r => <li key={r.key}>
      <div className="flex justify-between gap-3 text-sm"><span className="min-w-0 truncate" title={r.key}>{r.key || "—"}</span><span className="tabular-nums text-warm-gray-600">{number(r.n)}</span></div>
      <div className="mt-1 h-1.5 rounded-full bg-warm-gray-100"><div className="h-full rounded-full bg-ink" style={{ width: `${r.n / max * 100}%` }} /></div>
    </li>)}</ul> : <p className="mt-3 text-sm text-warm-gray-500">Nothing yet today.</p>}
  </section>;
}

function Trail({ visitor, now }: { visitor: LiveVisitor; now: string }) {
  return <ol className="mt-3 space-y-1 border-s border-warm-gray-200 ps-3 text-sm">
    {visitor.trail.map((step, i) => <li key={i} className={step.dim ? "text-warm-gray-500" : step.warn ? "text-[#8A4B00] dark:text-[#FCD34D]" : step.strong ? "font-semibold" : ""}>
      {step.at && <span className="me-2 inline-block min-w-16 text-xs tabular-nums text-warm-gray-500">{dayClock(step.at, now)}</span>}{step.text}
    </li>)}
  </ol>;
}

const linkClass = "underline underline-offset-4 hover:text-warm-gray-900";

/**
 * ugc live in the admin: the same snapshot as the Rex view (`pnpm live`), re-read every 15 s while this tab is visible.
 * Rows that appeared since the page was opened get a ✦ and a line in "What changed"; Clear drops the ones you've seen.
 */
export function LiveView({ initial }: { initial: LiveSnapshot | null }) {
  const [snap, setSnap] = useState(initial);
  const [changes, setChanges] = useState<Change[]>([]);
  const [error, setError] = useState<string | null>(initial ? null : "Couldn't read the live view.");
  const [reading, setReading] = useState(false);
  const last = useRef(initial);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true; setReading(true);
    try {
      const response = await fetch("/api/analytics/live/snapshot", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "Signed out" : `HTTP ${response.status}`);
      const next: LiveSnapshot = await response.json();
      const prev = last.current;
      last.current = next;
      setChanges(current => trackChanges(prev, next, current)); setSnap(next); setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't refresh"); }
    finally { busy.current = false; setReading(false); }
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(timer);
      if (document.visibilityState !== "visible") return;
      void refresh();
      timer = setInterval(refresh, LIVE_REFRESH_MS);
    };
    timer = setInterval(refresh, LIVE_REFRESH_MS);
    document.addEventListener("visibilitychange", start);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", start); };
  }, [refresh]);

  // The browser tab shows what needs you: postings to review, else unseen changes.
  const unseen = changes.filter(c => !c.seen).length;
  const reviewCount = snap?.review.length ?? 0;
  useEffect(() => {
    const base = "Live · Admin · ugc.community";
    document.title = reviewCount ? `(${reviewCount} to review) ${base}` : unseen ? `(${unseen} new) ${base}` : base;
    return () => { document.title = base; };
  }, [reviewCount, unseen]);

  if (!snap) return <section role="alert" className={panel}><h2 className="text-2xl">The live view is unavailable</h2><p className="mt-3 text-sm text-warm-gray-600">{error} Check the JOB_BOARD binding. It retries every 15 seconds.</p><button type="button" onClick={refresh} className="mt-4 underline underline-offset-4">Try again</button></section>;

  const marked = changedKeys(changes);
  const now = snap.at;
  const t = snap.today, y = snap.yday;
  const sentRecent = snap.sent.filter(recent(now));
  const clicksRecent = snap.clicks.filter(recent(now));
  const shownVisitors = snap.visitors.slice(0, 60);
  const sections = [
    ["live-review", `Review${snap.review.length ? ` (${snap.review.length})` : ""}`], ["live-applications", "Applications"], ["live-postings", "Postings"],
    ["live-visitors", "Visitors"], ["live-signups", "Sign-ups"],
  ];

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-3xl font-semibold"><span aria-hidden className={`inline-block size-2.5 rounded-full ${error ? "bg-warm-gray-300" : "bg-green-500 motion-safe:animate-pulse"}`} />Live</h2>
        <p className="mt-2 max-w-3xl text-sm text-warm-gray-600">Today on ugc.community, compared with yesterday up to the same time. The same view as <code className="text-xs">pnpm live</code> in Rex. Visitors and clicks count people who allow analytics.</p>
      </div>
      <div className="sm:text-end">
        <button type="button" onClick={refresh} disabled={reading} className="rounded-lg border border-warm-gray-200 bg-surface px-3 py-2 text-sm font-semibold hover:bg-warm-gray-100 disabled:opacity-60">{reading ? "Reading…" : "Refresh"}</button>
        <p className={`mt-2 ${quiet}`} aria-live="polite">{error ? `Couldn't refresh (${error}); showing ${clock(now)}.` : `Updated ${clock(now)} · read ${snap.readMs} ms · every ${LIVE_REFRESH_MS / 1000} s`}</p>
      </div>
    </header>

    <nav aria-label="Live sections" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{sections.map(([id, label]) => <a key={id} href={`#${id}`} className={linkClass}>{label}</a>)}</nav>

    {changes.length > 0 && <section aria-labelledby="live-changes" className={`${panel} border-warm-gray-900 dark:border-[#EDEDED]`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="live-changes" className="text-xl font-semibold">What changed <span className="text-base font-normal text-warm-gray-500">since you opened this tab</span></h3>
        <div className="flex gap-4 text-sm"><button type="button" className={linkClass} onClick={() => setChanges(c => markSeen(c))}>Mark seen</button><button type="button" className={linkClass} onClick={() => setChanges(c => dropSeen(markSeen(c)))}>Clear</button></div>
      </div>
      <ul className="mt-3 space-y-1 text-sm">{[...changes].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 30).map(c => <li key={c.key} className={c.seen ? "text-warm-gray-500" : ""}>
        <span className="me-2 inline-block min-w-16 text-xs tabular-nums text-warm-gray-500">{c.at ? dayClock(c.at, now) : ""}</span>{!c.seen && <span aria-hidden className="me-1">✦</span>}{c.text}
      </li>)}</ul>
    </section>}

    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Tile label="Visitors" today={t.visitors} yday={y.visitors} />
      <Tile label="Page views" today={t.views} yday={y.views} />
      <Tile label="Apply clicks" today={t.applyClicks} yday={y.applyClicks} />
      <Tile label="Applications sent" today={t.sent} yday={y.sent} />
      <Tile label="Sign-ups" today={t.signups} yday={y.signups} />
      <Tile label="New jobs" today={t.newJobs} yday={y.newJobs} />
      <Tile label="Email subscribes" today={t.subscribes} yday={y.subscribes} />
      <Tile label="Profiles saved" today={t.profiles} yday={y.profiles} />
    </div>

    <Hourly hourly={snap.hourly} at={now} />
    <div className="grid gap-4 md:grid-cols-3">
      <Bars title="Sources" rows={snap.sources} />
      <Bars title="Devices" rows={snap.devices} />
      <Bars title="Top pages" rows={snap.pages} />
    </div>

    <Section id="live-review" title="Needs review" count={snap.review.length} note="Oldest first">
      {snap.review.length ? <ul className="divide-y divide-warm-gray-200">{snap.review.map(j => <li key={j.id} className="py-3 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <Link href={`/dashboard/admin/opportunities#job-${j.id}`} className="font-medium underline-offset-4 hover:underline"><New on={marked.has(`job:${j.id}`)} />{j.company} — {j.title}</Link>
          <span className={quiet}>{j.edit_of ? `changes to a live listing${j.changes?.length ? ` (${j.changes.map(c => c.label.toLowerCase()).join(", ")})` : ""} · ` : ""}{j.status === "needs_changes" ? "waiting on brand · " : ""}submitted {ago(j.created_at, now)}</span>
        </div>
        {(j.review_flags.length > 0 || j.submitter_email) && <p className="mt-1 text-sm text-warm-gray-600">{j.submitter_email}{j.review_flags.length > 0 && <span className="ms-2 text-[#8A4B00] dark:text-[#FCD34D]">⚑ {j.review_flags.join(" · ")}</span>}</p>}
      </li>)}</ul> : <Empty>Nothing waiting. <Link href="/dashboard/admin/opportunities" className={linkClass}>Job review</Link></Empty>}
    </Section>

    <div id="live-applications" className="grid scroll-mt-24 gap-4 lg:grid-cols-2">
      <Section id="live-sent" title="Applications sent" count={sentRecent.length} note="Through the site · last 48 h">
        {sentRecent.length ? <ul className="space-y-2 text-sm">{sentRecent.map(a => <li key={a.id} className="flex flex-wrap justify-between gap-x-3">
          <Link href={`/jobs/${a.jobId}`} className="min-w-0 underline-offset-4 hover:underline"><New on={marked.has(a.id)} />{a.job}</Link>
          <span className={quiet}>{a.status} · {dayClock(a.at, now)}</span>
        </li>)}</ul> : <Empty>No applications sent in the last 48 hours.</Empty>}
      </Section>
      <Section id="live-clicks" title="Apply clicks" count={clicksRecent.length} note="Last 48 h · not applications">
        {clicksRecent.length ? <ul className="space-y-1 text-sm">{clicksRecent.map(c => {
          const visitor = snap.sessions[c.session];
          return <li key={c.id}><details className="group">
            <summary className="flex cursor-pointer list-none flex-wrap justify-between gap-x-3 rounded-md py-1 hover:bg-warm-gray-50 dark:hover:bg-[#1A1A1A]">
              <span className="min-w-0"><New on={marked.has(c.id)} /><span aria-hidden className="me-1 inline-block text-warm-gray-400 transition-transform group-open:rotate-90">›</span>{c.job}</span>
              <span className={quiet}>{c.destination} · {c.source} · {c.device} · {dayClock(c.at, now)}</span>
            </summary>
            <div className="pb-2 ps-4">
              {c.jobId && <Link href={`/jobs/${c.jobId}`} className={`text-xs ${linkClass}`}>Open posting</Link>}
              {visitor ? <Trail visitor={visitor} now={now} /> : <p className={`mt-2 ${quiet}`}>No trail for this visit.</p>}
            </div>
          </details></li>;
        })}</ul> : <Empty>No apply clicks in the last 48 hours.</Empty>}
      </Section>
    </div>

    <Section id="live-postings" title="Live postings" count={snap.postings.length} note="Today: seen · opened · applied (analytics) · /go clicks today and 7 days (everyone)">
      {snap.postings.length ? <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"><table className="w-full min-w-[36rem] text-left text-sm">
        <thead className="text-xs text-warm-gray-500"><tr><th scope="col" className="py-2 pe-3 font-medium">Posting</th><th scope="col" className="px-2 py-2 text-end font-medium">Seen</th><th scope="col" className="px-2 py-2 text-end font-medium">Opened</th><th scope="col" className="px-2 py-2 text-end font-medium">Applied</th><th scope="col" className="px-2 py-2 text-end font-medium">/go today</th><th scope="col" className="ps-2 py-2 text-end font-medium">/go 7d</th></tr></thead>
        <tbody className="divide-y divide-warm-gray-200">{snap.postings.map(p => <tr key={p.id}>
          <td className="py-2 pe-3"><Link href={`/jobs/${p.id}`} className="underline-offset-4 hover:underline"><New on={marked.has(`job:${p.id}`)} />{p.featured && <span className="me-1" title="Featured">★</span>}{p.company} — {p.title}</Link></td>
          <td className="px-2 py-2 text-end tabular-nums">{p.today.impressions || <span className="text-warm-gray-400">0</span>}</td>
          <td className="px-2 py-2 text-end tabular-nums">{p.today.opens || <span className="text-warm-gray-400">0</span>}</td>
          <td className="px-2 py-2 text-end font-semibold tabular-nums">{p.today.clicks || <span className="font-normal text-warm-gray-400">0</span>}</td>
          <td className="px-2 py-2 text-end tabular-nums">{p.goToday || <span className="text-warm-gray-400">0</span>}</td>
          <td className="ps-2 py-2 text-end tabular-nums">{p.clicks7d}</td>
        </tr>)}</tbody>
      </table></div> : <Empty>No live postings.</Empty>}
    </Section>

    <Section id="live-visitors" title="Visitors today" count={snap.visitors.length} note={snap.visitors.length > shownVisitors.length ? `Newest ${shownVisitors.length} · open one for its trail` : "Newest first · open one for its trail"}>
      {shownVisitors.length ? <ul className="divide-y divide-warm-gray-200">{shownVisitors.map(v => <li key={v.id}><details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 hover:bg-warm-gray-50 dark:hover:bg-[#1A1A1A]">
          <span className="min-w-0 text-sm"><New on={marked.has(`visit:${v.id}`)} /><span aria-hidden className="me-1 inline-block text-warm-gray-400 transition-transform group-open:rotate-90">›</span><span className="tabular-nums text-warm-gray-500">{clock(v.start)}</span> <span className="font-medium">{v.source}</span> · {v.device} · <span className="break-all">{v.pages[0] ?? "—"}</span>
            {v.did.map(d => <span key={d} className="ms-2 rounded-full border border-warm-gray-300 px-2 py-0.5 text-xs">{d}</span>)}</span>
          <span className={quiet}>{v.pages.length} page{v.pages.length === 1 ? "" : "s"}{v.engaged ? ` · ${duration(v.engaged)} engaged` : ""}</span>
        </summary>
        <div className="pb-3 ps-4"><Trail visitor={v} now={now} /></div>
      </details></li>)}</ul> : <Empty>No visitors yet today.</Empty>}
    </Section>

    <Section id="live-signups" title="Sign-ups today" count={snap.signups.length}>
      {snap.signups.length ? <ul className="space-y-1 text-sm">{snap.signups.map(u => <li key={u.id} className="flex flex-wrap justify-between gap-x-3">
        <Link href="/dashboard/admin/users" className="min-w-0 break-all underline-offset-4 hover:underline"><New on={marked.has(`user:${u.id}`)} />{u.email}</Link><span className={quiet}>{clock(u.at)}</span>
      </li>)}</ul> : <Empty>No sign-ups yet today.</Empty>}
    </Section>

    <p className={`max-w-4xl leading-5 ${quiet}`}>Brand outreach (replies, opt-outs, weekly runs) is only in the Rex view: it reads files on the Mac mini. <Link href="/dashboard/admin/analytics" className={linkClass}>Product analytics</Link> has the 7–90 day reports.</p>
  </div>;
}
