"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeCheck, Flag, Play, X } from "lucide-react";
import { formatDuration, streamPlayerUrl, type PublicPortfolioItem } from "@/lib/job-board/portfolio-shared";
import { COMMUNITY_REPORT_REASONS, type CommunitySubject } from "@/lib/job-board/community-reports-shared";

const label = "mb-2.5 text-sm font-medium text-warm-gray-600";

/**
 * A creator's portfolio on their profile (design "Creator profile with portfolio"): up to three featured videos
 * large, then every video in a grid with a filter by format. Linked videos open on their platform; uploaded ones
 * play here, in Cloudflare Stream's player.
 */
export function ProfilePortfolio({ items, name }: { items: PublicPortfolioItem[]; name: string }) {
  const [format, setFormat] = useState<string>("All");
  const [playing, setPlaying] = useState<PublicPortfolioItem | null>(null);
  const [reporting, setReporting] = useState<PublicPortfolioItem | null>(null);
  const featured = items.filter(item => item.featured).slice(0, 3);
  const counts = new Map<string, number>();
  for (const item of items) for (const tag of item.formats) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const chips = [["All", items.length] as const, ...[...counts.entries()].sort((a, b) => b[1] - a[1])];
  const shown = format === "All" ? items : items.filter(item => item.formats.includes(format as never));

  return <>
    {featured.length > 0 && <section aria-labelledby="featured-heading" className="mb-10">
      <h2 id="featured-heading" className={label}>Featured</h2>
      <ul className="grid gap-4 sm:grid-cols-3">{featured.map(item => <li key={item.id}><VideoCard item={item} large onPlay={setPlaying} onReport={setReporting} /></li>)}</ul>
    </section>}
    <section aria-labelledby="portfolio-heading" className="mb-10">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="portfolio-heading" className="text-sm font-medium text-warm-gray-600">Portfolio <span className="font-mono text-warm-gray-500">{items.length}</span></h2>
      </div>
      {chips.length > 2 && <div role="group" aria-label="Filter by format" className="mb-4 flex flex-wrap gap-1.5">
        {chips.map(([chip, count]) => <button key={chip} type="button" aria-pressed={format === chip} onClick={() => setFormat(chip)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] ${format === chip ? "border-warm-gray-900 bg-warm-gray-900 text-warm-white dark:border-[#EDEDED] dark:bg-[#EDEDED] dark:text-[#0A0A0A]" : "border-field-line bg-surface text-warm-gray-800 hover:bg-peach-100"}`}>
          {chip}<span className="font-mono text-xs opacity-70">{count}</span></button>)}
      </div>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{shown.map(item => <li key={item.id}><VideoCard item={item} onPlay={setPlaying} onReport={setReporting} /></li>)}</ul>
    </section>
    {playing && <Player item={playing} onClose={() => setPlaying(null)} />}
    {reporting && <ReportDialog subjectType="portfolio_item" subjectId={reporting.id} heading="Report this video" context={`“${reporting.title}” on ${name}’s profile`} onClose={() => setReporting(null)} />}
  </>;
}

function VideoCard({ item, large = false, onPlay, onReport }: { item: PublicPortfolioItem; large?: boolean; onPlay: (item: PublicPortfolioItem) => void; onReport: (item: PublicPortfolioItem) => void }) {
  const thumb = <div className={`relative overflow-hidden rounded-[10px] bg-peach-100 ${large ? "aspect-[9/14]" : "aspect-[9/13]"}`}>
    {/* eslint-disable-next-line @next/next/no-img-element -- Thumbnails from R2 or Stream; the Worker has no image optimizer. */}
    {item.thumbnail ? <img src={item.thumbnail} alt="" loading="lazy" className="absolute inset-0 size-full !h-full object-cover" /> : <span aria-hidden="true" className="flex size-full items-center justify-center text-warm-gray-500"><Play size={28} /></span>}
    <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">{item.platformLabel}</span>
    {item.durationSeconds ? <span className="absolute bottom-2 right-2 rounded bg-black/65 px-1.5 font-mono text-[11px] text-white">{formatDuration(item.durationSeconds)}</span> : null}
  </div>;
  const body = <>
    {thumb}
    <span className={`mt-2 block font-medium text-warm-gray-900 ${large ? "text-[15px]" : "text-sm"} line-clamp-2`}>{item.title}</span>
  </>;
  return <div className="group min-w-0">
    {item.kind === "upload"
      ? <button type="button" onClick={() => onPlay(item)} className="block w-full text-left" aria-label={`Play ${item.title}`}>{body}</button>
      : <a href={item.url ?? "#"} target="_blank" rel="noopener noreferrer nofollow" className="block">{body}<span className="sr-only"> (opens on {item.platformLabel})</span></a>}
    {item.formats.length > 0 && <ul className="mt-1.5 flex flex-wrap gap-1">{item.formats.map(tag => <li key={tag} className="rounded-full bg-peach-100 px-2 py-0.5 text-[11px] text-warm-gray-700">{tag}</li>)}</ul>}
    {item.verifiedCompany
      ? <p className="mt-1.5 flex items-start gap-1 text-xs text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={14} aria-hidden="true" className="mt-px shrink-0" />Hired by {item.verifiedCompany} through ugc.community</p>
      : item.madeFor ? <p className="mt-1.5 text-xs text-warm-gray-600">Made for {item.madeFor}</p> : null}
    <button type="button" onClick={() => onReport(item)} className="mt-1 inline-flex min-h-8 items-center gap-1 text-xs text-warm-gray-500 opacity-80 hover:text-warm-gray-900 hover:underline">
      <Flag size={12} aria-hidden="true" />Report<span className="sr-only"> {item.title}</span></button>
  </div>;
}

function Player({ item, onClose }: { item: PublicPortfolioItem; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={onClose} aria-label={item.title} className="m-auto w-[min(420px,92vw)] rounded-[14px] border border-field-line bg-surface p-0 text-warm-gray-900 backdrop:bg-black/70">
    <div className="flex items-center justify-between gap-3 px-4 py-3"><p className="min-w-0 truncate text-sm font-medium">{item.title}</p>
      <button type="button" onClick={() => ref.current?.close()} className="inline-flex size-9 items-center justify-center rounded-full hover:bg-peach-100" aria-label="Close"><X size={18} /></button></div>
    <div className="aspect-[9/16] bg-black">
      <iframe src={`${streamPlayerUrl(item.streamId!)}?autoplay=true`} title={item.title} allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture" allowFullScreen className="size-full border-0" />
    </div>
  </dialog>;
}

/** The report dialog for a portfolio video, a testimonial or a confirmation request. */
export function ReportDialog({ subjectType, subjectId, heading, context, onClose }: { subjectType: CommunitySubject; subjectId: string; heading: string; context: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState(""), [details, setDetails] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle"), [error, setError] = useState("");
  useEffect(() => { ref.current?.showModal(); }, []);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!reason) { setError("Choose a reason"); return; }
    setState("sending"); setError("");
    try {
      const response = await fetch("/api/job-board/community-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subjectType, subjectId, reason, details }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not send your report");
      setState("sent");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not send your report"); setState("idle"); }
  }
  return <dialog ref={ref} onClose={onClose} aria-labelledby="report-heading" className="m-auto w-[min(460px,92vw)] rounded-[14px] border border-field-line bg-surface p-6 text-warm-gray-900 backdrop:bg-black/60">
    <h2 id="report-heading" className="text-xl tracking-[-0.02em]">{heading}</h2>
    <p className="mb-4 mt-1 text-sm text-warm-gray-600">{context}</p>
    {state === "sent" ? <>
      <p role="status" className="mb-4 text-sm">Thanks. An admin will look at it. The creator isn’t told who reported it.</p>
      <button type="button" onClick={() => ref.current?.close()} className="primary-action min-h-11 rounded-[8px] px-5 text-sm font-semibold">Done</button>
    </> : <form onSubmit={send} className="space-y-3">
      <fieldset className="space-y-1"><legend className="mb-1 text-sm font-medium">What’s wrong?</legend>
        {Object.entries(COMMUNITY_REPORT_REASONS[subjectType]).map(([value, text]) => <label key={value} className="flex min-h-10 items-center gap-3 text-sm">
          <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} className="size-4 accent-coral-dark" />{text}</label>)}
      </fieldset>
      <label className="block text-sm font-medium">Details <span className="font-normal text-warm-gray-500">(optional)</span>
        <textarea value={details} onChange={event => setDetails(event.target.value)} maxLength={500} rows={3} className="mt-1 block w-full rounded-[8px] border border-field-line bg-surface px-3 py-2 text-sm font-normal" /></label>
      {error && <p role="alert" className="text-sm font-medium text-[#B0213F] dark:text-[#FF8A8F]">{error}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="submit" disabled={state === "sending"} className="primary-action min-h-11 rounded-[8px] px-5 text-sm font-semibold disabled:opacity-50">{state === "sending" ? "Sending…" : "Send report"}</button>
        <button type="button" onClick={() => ref.current?.close()} className="min-h-11 rounded-[8px] border border-field-line px-5 text-sm font-semibold">Cancel</button>
      </div>
    </form>}
  </dialog>;
}

/** A quiet "Report" link for a testimonial. */
export function ReportTestimonial({ collabId, company, label: text = "Report" }: { collabId: string; company: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-8 items-center gap-1 text-left text-xs text-warm-gray-500 hover:text-warm-gray-900 hover:underline"><Flag size={12} aria-hidden="true" className="shrink-0" />{text}</button>
    {open && <ReportDialog subjectType="testimonial" subjectId={collabId} heading="Report this testimonial" context={`The testimonial from ${company}`} onClose={() => setOpen(false)} />}
  </>;
}
