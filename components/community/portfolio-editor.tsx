"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, BadgeCheck, Link2, Play, Star, Trash2, Upload } from "lucide-react";
import {
  PLATFORM_LABELS, PORTFOLIO_FORMATS, PORTFOLIO_LIMITS, UPLOAD_TYPES, formatDuration,
  type PortfolioFormat, type PortfolioItem,
} from "@/lib/job-board/portfolio-shared";
import { RATE_FIELDS, parseRateInput, type RateVisibility, type Rates } from "@/lib/job-board/rates";

const card = "rounded-[12px] border border-field-line bg-surface";
const input = "mt-1 block h-11 w-full rounded-[8px] border border-field-line bg-surface px-3 text-[15px] text-warm-gray-900";
const ghostButton = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-50";
// Same shape as ghostButton, with the featured colors instead of the surface ones (mixing both lets CSS order pick).
const featuredButton = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[8px] border border-[#E8B54A] bg-[#FFF6DC] px-3.5 text-sm font-medium text-[#7A4B00] hover:bg-[#FCEBBE] disabled:opacity-50 dark:border-[#6B5524] dark:bg-[#2A2310] dark:text-[#F5D27A] dark:hover:bg-[#3A3016]";
const primaryButton = "primary-action inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] px-[18px] text-[15px] font-semibold disabled:opacity-50";

async function call<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
  return result as T;
}

/** Portfolio editor (design "Portfolio editor" and the mobile editor/upload screens). */
export function PortfolioEditor({ initialItems, uploadsEnabled, publicHref, initialRates, initialVisibility, hasProfile }: {
  initialItems: PortfolioItem[]; uploadsEnabled: boolean; publicHref: string | null;
  initialRates: Rates | null; initialVisibility: RateVisibility; hasProfile: boolean;
}) {
  const [items, setItems] = useState(initialItems);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const uploads = items.filter(item => item.kind === "upload").length;
  const featured = items.filter(item => item.featured).length;
  const pending = items.some(item => item.streamStatus === "uploading" || item.streamStatus === "processing");

  const refresh = useCallback(async () => {
    try { setItems((await call<{ items: PortfolioItem[] }>("/api/job-board/portfolio", "GET")).items); } catch { /* try again on the next tick */ }
  }, []);
  // Stream processing usually takes under a minute: check every 5 seconds while something is processing.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [pending, refresh]);

  async function act(id: string, run: () => Promise<void>) {
    setBusy(id); setError("");
    try { await run(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Something went wrong"); } finally { setBusy(null); }
  }
  const replace = (item: PortfolioItem) => setItems(current => current.map(existing => existing.id === item.id ? item : existing));
  const toggleFeatured = (item: PortfolioItem) => act(item.id, async () => replace((await call<{ item: PortfolioItem }>(`/api/job-board/portfolio/items/${item.id}`, "PATCH", { featured: !item.featured })).item));
  const remove = (item: PortfolioItem) => act(item.id, async () => {
    await call(`/api/job-board/portfolio/items/${item.id}`, "DELETE");
    setItems(current => current.filter(existing => existing.id !== item.id));
  });
  const move = (index: number, by: -1 | 1) => act(items[index].id, async () => {
    const next = [...items];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setItems(next);
    setItems((await call<{ items: PortfolioItem[] }>("/api/job-board/portfolio/order", "PUT", { ids: next.map(item => item.id) })).items);
  });

  return <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
    <div className="min-w-0 space-y-6">
      <section aria-labelledby="videos-heading" className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-field-line px-5 py-3.5">
          <h2 id="videos-heading" className="text-[17px]">Your videos <span className="font-mono text-sm font-normal text-warm-gray-500">{items.length} of {PORTFOLIO_LIMITS.maxItems}</span></h2>
          <p className="text-[13px] text-warm-gray-600"><span className="font-mono">{uploads} of {PORTFOLIO_LIMITS.maxUploads}</span> uploads · <span className="font-mono">{featured}/{PORTFOLIO_LIMITS.maxFeatured}</span> featured</p>
        </div>
        {items.length === 0
          ? <p className="px-5 py-8 text-center text-sm text-warm-gray-600">No videos yet. Add a link or upload a video to start your portfolio. Brands see it on your profile and with every application.</p>
          : <ol>{items.map((item, index) => <li key={item.id} className="flex gap-3 border-b border-field-line px-4 py-3.5 last:border-b-0 sm:gap-4 sm:px-5">
            <Thumb item={item} />
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <ItemDetails item={item} onSaved={replace} />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => toggleFeatured(item)} disabled={busy === item.id || item.hidden || item.streamStatus === "failed"} aria-pressed={item.featured}
                  className={`${item.featured ? featuredButton : ghostButton} min-h-9 px-2.5`}>
                  <Star size={14} aria-hidden="true" fill={item.featured ? "currentColor" : "none"} />{item.featured ? "Featured" : "Feature"}</button>
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0 || busy !== null} className={`${ghostButton} min-h-9 px-2.5`} aria-label={`Move ${item.title} up`}><ArrowUp size={14} /></button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === items.length - 1 || busy !== null} className={`${ghostButton} min-h-9 px-2.5`} aria-label={`Move ${item.title} down`}><ArrowDown size={14} /></button>
                <ConfirmRemove item={item} disabled={busy === item.id} onRemove={() => remove(item)} />
              </div>
            </div>
          </li>)}</ol>}
        <p className="border-t border-field-line bg-warm-white px-5 py-3 text-[13px] text-warm-gray-600">Linked videos open on their platform; uploaded ones play on your profile once we’ve reviewed them. Removing a video takes it off every page, including applications you already sent.</p>
      </section>
      {error && <p role="alert" className="rounded-[8px] border border-[#F5C2C4] bg-[#FFF5F5] px-4 py-3 text-sm text-[#A51D26] dark:border-[#5A2A2D] dark:bg-[#2A1517] dark:text-[#FF8A8F]">{error}</p>}
    </div>
    <div className="space-y-4 lg:sticky lg:top-24">
      <AddVideo full={items.length >= PORTFOLIO_LIMITS.maxItems} uploadsFull={uploads >= PORTFOLIO_LIMITS.maxUploads} uploadsEnabled={uploadsEnabled}
        onAdded={item => setItems(current => [...current, item])} onUpdated={replace} />
      {publicHref && <a href={publicHref} className={`${ghostButton} w-full`}>View public profile</a>}
    </div>
    <div className="min-w-0 lg:col-span-2"><RatesForm initialRates={initialRates} initialVisibility={initialVisibility} hasProfile={hasProfile} /></div>
  </div>;
}

function Thumb({ item }: { item: PortfolioItem }) {
  return <div className="relative aspect-[9/13] w-16 shrink-0 self-start overflow-hidden rounded-[8px] bg-peach-100 sm:w-20">
    {/* eslint-disable-next-line @next/next/no-img-element -- Thumbnails from R2 or Stream; the Worker has no image optimizer. */}
    {item.thumbnail ? <img src={item.thumbnail} alt="" className="absolute inset-0 size-full !h-full object-cover" /> : <span aria-hidden="true" className="flex size-full items-center justify-center text-warm-gray-500"><Play size={20} /></span>}
    {item.durationSeconds ? <span className="absolute bottom-1 right-1 rounded bg-black/65 px-1 font-mono text-[10px] text-white">{formatDuration(item.durationSeconds)}</span> : null}
  </div>;
}

function statusLine(item: PortfolioItem) {
  if (item.review === "rejected") return { tone: "error", text: `Not approved, so it doesn’t show on any page.${item.hiddenNote ? ` Note from ugc.community: “${item.hiddenNote.trim()}”` : ""} You can delete it.` };
  if (item.hidden) return { tone: "error", text: `Hidden by moderation. It doesn’t show on any page.${item.hiddenNote ? ` Note from ugc.community: “${item.hiddenNote.trim()}”` : ""}` };
  if (item.streamStatus === "uploading") return { tone: "wait", text: "Waiting for the upload to finish…" };
  if (item.streamStatus === "processing") return { tone: "wait", text: "Processing. Usually under a minute. Then we review it before it shows on your profile." };
  if (item.review === "waiting") return { tone: "wait", text: "Waiting for review. Only you can see it until we approve it, usually within a day. We’ll email you." };
  if (item.streamStatus === "failed") return { tone: "error", text: "We couldn’t process this video. Try exporting it again as MP4 (up to 90 seconds) and upload it again." };
  return null;
}

function ItemDetails({ item, onSaved }: { item: PortfolioItem; onSaved: (item: PortfolioItem) => void }) {
  const [editing, setEditing] = useState(false);
  const source = item.kind === "upload" ? "Uploaded" : PLATFORM_LABELS[item.platform ?? ""] ?? "Link";
  const status = statusLine(item);
  if (editing) return <ItemForm item={item} onDone={saved => { if (saved) onSaved(saved); setEditing(false); }} />;
  return <>
    <p className="font-medium text-warm-gray-900">{item.title}</p>
    <p className="text-[13px] text-warm-gray-600">{source}{item.madeFor ? ` · made for ${item.madeFor}` : ""}
      {" · "}<button type="button" onClick={() => setEditing(true)} className="underline underline-offset-4 hover:text-warm-gray-900">Edit<span className="sr-only"> {item.title}</span></button></p>
    {item.formats.length > 0 && <ul className="mt-1.5 flex flex-wrap gap-1">{item.formats.map(tag => <li key={tag} className="rounded-full bg-peach-100 px-2 py-0.5 text-[11px] text-warm-gray-700">{tag}</li>)}</ul>}
    {item.verifiedCompany && <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-[#0F5C2E] dark:text-[#8FE0B5]"><BadgeCheck size={13} aria-hidden="true" />Linked to a verified job</p>}
    {status && <p className={`mt-1.5 text-xs ${status.tone === "error" ? "text-[#A51D26] dark:text-[#FF8A8F]" : "text-[#8A4B00] dark:text-[#FCD34D]"}`}>{status.text}</p>}
  </>;
}

function FormatPicker({ value, onChange }: { value: PortfolioFormat[]; onChange: (formats: PortfolioFormat[]) => void }) {
  return <fieldset className="mt-3"><legend className="text-sm font-medium text-warm-gray-800">What it shows <span className="font-normal text-warm-gray-500">(pick up to {PORTFOLIO_LIMITS.maxFormats})</span></legend>
    <div className="mt-1.5 flex flex-wrap gap-1.5">{PORTFOLIO_FORMATS.map(format => {
      const on = value.includes(format);
      return <button key={format} type="button" aria-pressed={on} disabled={!on && value.length >= PORTFOLIO_LIMITS.maxFormats}
        onClick={() => onChange(on ? value.filter(existing => existing !== format) : [...value, format])}
        className={`inline-flex h-8 items-center rounded-full border px-3 text-[13px] disabled:opacity-40 ${on ? "border-warm-gray-900 bg-warm-gray-900 text-warm-white dark:border-[#EDEDED] dark:bg-[#EDEDED] dark:text-[#0A0A0A]" : "border-field-line bg-surface text-warm-gray-800 hover:bg-peach-100"}`}>{format}</button>;
    })}</div></fieldset>;
}

function ItemForm({ item, onDone }: { item: PortfolioItem; onDone: (item: PortfolioItem | null) => void }) {
  const [title, setTitle] = useState(item.title), [formats, setFormats] = useState(item.formats), [madeFor, setMadeFor] = useState(item.madeFor ?? "");
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try { onDone((await call<{ item: PortfolioItem }>(`/api/job-board/portfolio/items/${item.id}`, "PATCH", { title, formats, madeFor })).item); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save"); setSaving(false); }
  }
  return <form onSubmit={save} className="rounded-[8px] border border-field-line bg-warm-white p-3">
    <label className="block text-sm font-medium text-warm-gray-800">Title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={PORTFOLIO_LIMITS.maxTitle} required className={input} /></label>
    <FormatPicker value={formats} onChange={setFormats} />
    <label className="mt-3 block text-sm font-medium text-warm-gray-800">Made for <span className="font-normal text-warm-gray-500">(optional)</span><input value={madeFor} onChange={event => setMadeFor(event.target.value)} maxLength={PORTFOLIO_LIMITS.maxMadeFor} className={input} /></label>
    {error && <p role="alert" className="mt-2 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
    <div className="mt-3 flex gap-2"><button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save"}</button><button type="button" onClick={() => onDone(null)} className={ghostButton}>Cancel</button></div>
  </form>;
}

function ConfirmRemove({ item, disabled, onRemove }: { item: PortfolioItem; disabled: boolean; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" onClick={() => setAsking(true)} disabled={disabled} className={`${ghostButton} min-h-9 px-2.5`} aria-label={`Remove ${item.title}`}><Trash2 size={14} /></button>;
  return <span className="inline-flex flex-wrap items-center gap-1.5 text-[13px]">Remove from every page?
    <button type="button" onClick={() => { setAsking(false); onRemove(); }} className="inline-flex min-h-9 items-center rounded-[8px] bg-[#B0213F] px-3 font-medium text-white">Remove</button>
    <button type="button" onClick={() => setAsking(false)} className={`${ghostButton} min-h-9`}>Keep</button></span>;
}

function AddVideo({ full, uploadsFull, uploadsEnabled, onAdded, onUpdated }: { full: boolean; uploadsFull: boolean; uploadsEnabled: boolean; onAdded: (item: PortfolioItem) => void; onUpdated: (item: PortfolioItem) => void }) {
  const [tab, setTab] = useState<"link" | "upload">("link");
  return <section aria-labelledby="add-heading" className={`${card} p-5`}>
    <h2 id="add-heading" className="mb-3 text-[17px]">Add a video</h2>
    {full ? <p className="text-sm text-warm-gray-700">You have {PORTFOLIO_LIMITS.maxItems} of {PORTFOLIO_LIMITS.maxItems} videos. Remove one to add another.</p> : <>
      <div role="tablist" aria-label="How to add" className="mb-4 grid grid-cols-2 gap-1 rounded-[8px] bg-peach-100 p-1">
        {(["link", "upload"] as const).map(value => <button key={value} role="tab" type="button" aria-selected={tab === value} onClick={() => setTab(value)}
          className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[6px] text-sm font-medium ${tab === value ? "bg-surface text-warm-gray-900 shadow-sm" : "text-warm-gray-600"}`}>
          {value === "link" ? <><Link2 size={15} aria-hidden="true" />Paste a link</> : <><Upload size={15} aria-hidden="true" />Upload a video</>}</button>)}
      </div>
      {tab === "link" ? <AddLink onAdded={onAdded} onUpload={() => setTab("upload")} />
        : !uploadsEnabled ? <p className="text-sm text-warm-gray-700">Video uploads aren’t switched on yet. Add a link for now.</p>
        : uploadsFull ? <p className="text-sm text-warm-gray-700">You’ve used all {PORTFOLIO_LIMITS.maxUploads} uploads. You can still add links.</p>
        : <AddUpload onAdded={onAdded} onUpdated={onUpdated} />}
    </>}
  </section>;
}

function AddLink({ onAdded, onUpload }: { onAdded: (item: PortfolioItem) => void; onUpload: () => void }) {
  const [url, setUrl] = useState(""), [title, setTitle] = useState(""), [formats, setFormats] = useState<PortfolioFormat[]>([]), [madeFor, setMadeFor] = useState("");
  const [preview, setPreview] = useState<{ platform: string; title: string } | null>(null);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function lookUp() {
    if (!url.trim()) return;
    try {
      const result = await call<{ preview: { platform: string; title: string } | null }>("/api/job-board/portfolio/preview", "POST", { url });
      setPreview(result.preview);
      if (result.preview?.title && !title) setTitle(result.preview.title);
    } catch { setPreview(null); }
  }
  async function add(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      onAdded((await call<{ item: PortfolioItem }>("/api/job-board/portfolio", "POST", { url, title, formats, madeFor })).item);
      setUrl(""); setTitle(""); setFormats([]); setMadeFor(""); setPreview(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not add that video"); }
    finally { setSaving(false); }
  }
  return <form onSubmit={add}>
    <label className="block text-sm font-medium text-warm-gray-800">Link
      <input type="url" inputMode="url" value={url} onChange={event => { setUrl(event.target.value); setPreview(null); }} onBlur={lookUp} required placeholder="https://www.tiktok.com/@you/video/…" className={input} /></label>
    <p className="mt-1 text-xs text-warm-gray-600">TikTok, Instagram, YouTube or Vimeo. Video not posted anywhere? Use <button type="button" onClick={onUpload} className="underline underline-offset-4">Upload a video</button>.</p>
    {preview && <p className="mt-2 rounded-[8px] bg-warm-white px-3 py-2 text-[13px] text-warm-gray-700">{preview.platform} · {preview.title ? "title and thumbnail found" : "found"}</p>}
    <label className="mt-3 block text-sm font-medium text-warm-gray-800">Title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={PORTFOLIO_LIMITS.maxTitle} placeholder="Filled in from the video when we can" className={input} /></label>
    <FormatPicker value={formats} onChange={setFormats} />
    <label className="mt-3 block text-sm font-medium text-warm-gray-800">Made for <span className="font-normal text-warm-gray-500">(optional)</span>
      <input value={madeFor} onChange={event => setMadeFor(event.target.value)} maxLength={PORTFOLIO_LIMITS.maxMadeFor} placeholder="Brand name" className={input} /></label>
    <p className="mt-1 text-xs text-warm-gray-600">Shown as “Made for …”. Only jobs a brand confirmed get the verified mark.</p>
    {error && <p role="alert" className="mt-3 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
    <button type="submit" disabled={saving} className={`${primaryButton} mt-4 w-full`}>{saving ? "Adding…" : "Add to portfolio"}</button>
  </form>;
}

/** Reads a video file's length in the browser, so a long video is refused before it uploads. */
function videoLength(file: File) {
  return new Promise<number | null>(resolve => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => { URL.revokeObjectURL(url); resolve(value); };
    video.preload = "metadata";
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    setTimeout(() => done(null), 5000);
    video.src = url;
  });
}

function AddUpload({ onAdded, onUpdated }: { onAdded: (item: PortfolioItem) => void; onUpdated: (item: PortfolioItem) => void }) {
  const [file, setFile] = useState<File | null>(null), [duration, setDuration] = useState<number | null>(null);
  const [title, setTitle] = useState(""), [formats, setFormats] = useState<PortfolioFormat[]>([]), [madeFor, setMadeFor] = useState("");
  const [progress, setProgress] = useState<number | null>(null), [error, setError] = useState(""), [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function choose(next: File | undefined) {
    setError("");
    if (!next) return;
    if (!(UPLOAD_TYPES as readonly string[]).includes(next.type)) { setError("Use an MP4, MOV or WebM video."); return; }
    if (next.size > PORTFOLIO_LIMITS.maxUploadBytes) { setError(`Videos can be up to ${PORTFOLIO_LIMITS.maxUploadBytes / 1024 / 1024} MB.`); return; }
    const length = await videoLength(next);
    if (length !== null && length > PORTFOLIO_LIMITS.maxDurationSeconds + 0.5) { setError(`This video is ${formatDuration(length)} long. Uploads can be up to ${PORTFOLIO_LIMITS.maxDurationSeconds} seconds: trim it and try again.`); return; }
    setFile(next); setDuration(length);
    if (!title) setTitle(next.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, PORTFOLIO_LIMITS.maxTitle));
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file) { setError("Choose a video first"); return; }
    setError(""); setProgress(0);
    try {
      const started = await call<{ item: PortfolioItem; uploadURL: string }>("/api/job-board/portfolio/uploads", "POST",
        { title, formats, madeFor, name: file.name, size: file.size, type: file.type, durationSeconds: duration });
      onAdded(started.item);
      await new Promise<void>((resolve, reject) => {
        const request = new XMLHttpRequest();
        const body = new FormData(); body.append("file", file);
        request.upload.onprogress = progressEvent => { if (progressEvent.lengthComputable) setProgress(Math.round(progressEvent.loaded / progressEvent.total * 100)); };
        request.onload = () => request.status < 300 ? resolve() : reject(new Error("The upload didn’t go through. Please try again."));
        request.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
        request.open("POST", started.uploadURL); request.send(body);
      });
      onUpdated((await call<{ item: PortfolioItem }>("/api/job-board/portfolio/uploads", "PUT", { id: started.item.id })).item);
      setFile(null); setTitle(""); setFormats([]); setMadeFor(""); setProgress(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not upload the video"); setProgress(null); }
  }

  const uploading = progress !== null;
  return <form onSubmit={upload}>
    <div onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files[0]); }}
      className={`rounded-[10px] border-2 border-dashed p-5 text-center ${dragging ? "border-warm-gray-900 bg-peach-100" : "border-field-line bg-warm-white"}`}>
      <Upload size={22} aria-hidden="true" className="mx-auto mb-2 text-warm-gray-500" />
      {file ? <p className="text-sm font-medium text-warm-gray-900 [overflow-wrap:anywhere]">{file.name}{duration ? <span className="font-mono font-normal text-warm-gray-600"> · {formatDuration(duration)}</span> : null}</p>
        : <p className="text-sm font-medium text-warm-gray-900">Drop a video or <button type="button" onClick={() => fileInput.current?.click()} className="underline underline-offset-4">choose a file</button></p>}
      <p className="mt-1 text-xs text-warm-gray-600">MP4, MOV or WebM · up to {PORTFOLIO_LIMITS.maxDurationSeconds} seconds · {PORTFOLIO_LIMITS.maxUploadBytes / 1024 / 1024} MB · reviewed before it shows</p>
      {file && !uploading && <button type="button" onClick={() => fileInput.current?.click()} className="mt-2 text-xs underline underline-offset-4">Choose another</button>}
      <input ref={fileInput} type="file" accept={UPLOAD_TYPES.join(",")} className="sr-only" tabIndex={-1} onChange={event => void choose(event.target.files?.[0])} />
    </div>
    {uploading && <div className="mt-3"><div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress" className="h-2 overflow-hidden rounded-full bg-peach-100">
      <div className="h-full bg-warm-gray-900 transition-[width] dark:bg-[#EDEDED]" style={{ width: `${progress}%` }} /></div>
      <p className="mt-1 flex justify-between text-xs text-warm-gray-600"><span>Keep this tab open until the upload finishes.</span><span className="font-mono">{progress}%</span></p></div>}
    <label className="mt-3 block text-sm font-medium text-warm-gray-800">Title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={PORTFOLIO_LIMITS.maxTitle} required className={input} /></label>
    <FormatPicker value={formats} onChange={setFormats} />
    <label className="mt-3 block text-sm font-medium text-warm-gray-800">Made for <span className="font-normal text-warm-gray-500">(optional)</span>
      <input value={madeFor} onChange={event => setMadeFor(event.target.value)} maxLength={PORTFOLIO_LIMITS.maxMadeFor} className={input} /></label>
    {error && <p role="alert" className="mt-3 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
    <button type="submit" disabled={!file || uploading} className={`${primaryButton} mt-4 w-full`}>{uploading ? "Uploading…" : "Upload"}</button>
  </form>;
}

function RatesForm({ initialRates, initialVisibility, hasProfile }: { initialRates: Rates | null; initialVisibility: RateVisibility; hasProfile: boolean }) {
  const text = (rates: Rates | null) => Object.fromEntries(RATE_FIELDS.map(field => [field.key, rates?.[field.key] ? String(rates[field.key]) : ""])) as Record<string, string>;
  const [values, setValues] = useState(() => text(initialRates));
  const [visibility, setVisibility] = useState<RateVisibility>(initialVisibility);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle"), [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    const rates: Rates = {};
    for (const field of RATE_FIELDS) {
      const parsed = parseRateInput(values[field.key]);
      if (parsed === "invalid") { setError(`${field.label}: use whole dollars, like 150`); return; }
      rates[field.key] = parsed;
    }
    setState("saving");
    try { await call("/api/job-board/rates", "PUT", { rates, visibility }); setState("saved"); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save your rates"); setState("idle"); }
  }
  const options: { value: RateVisibility; label: string; hint: string }[] = [
    { value: "public", label: "Everyone", hint: `Profile and directory show “From $${values.oneVideo || values.bundle3 || "…"}”` },
    { value: "applications", label: "Only brands I apply to", hint: "Sent with applications, hidden on your profile" },
    { value: "hidden", label: "No one", hint: "Keep them for yourself" },
  ];
  return <section aria-labelledby="rates-heading" className={`${card} p-5`}>
    <h2 id="rates-heading" className="text-[17px]">Rates</h2>
    <p className="mb-4 mt-1 text-sm text-warm-gray-600">Starting prices in USD. Leave any blank. Applications you already sent keep the rates they had.</p>
    {!hasProfile ? <p className="text-sm text-warm-gray-700">Save your <a href="/apply-profile" className="underline underline-offset-4">creator profile</a> first, then add your rates here.</p> :
    <form onSubmit={save}>
      <div className="grid gap-3 sm:grid-cols-2">{RATE_FIELDS.map(field => <label key={field.key} className="block text-sm font-medium text-warm-gray-800">{field.label}{field.addOn ? <span className="font-normal text-warm-gray-500"> (add-on)</span> : null}
        <span className="relative mt-1 block"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-warm-gray-500">{field.addOn ? "+$" : "$"}</span>
          <input inputMode="numeric" value={values[field.key]} onChange={event => { setValues({ ...values, [field.key]: event.target.value }); setState("idle"); }} className={`${input} mt-0 ${field.addOn ? "pl-8" : "pl-6"} font-mono`} /></span></label>)}</div>
      <fieldset className="mt-5"><legend className="text-sm font-medium text-warm-gray-800">Who sees your rates</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">{options.map(option => <label key={option.value} className={`flex cursor-pointer gap-2.5 rounded-[8px] border p-3 text-sm ${visibility === option.value ? "border-warm-gray-900 dark:border-[#EDEDED]" : "border-field-line"}`}>
          <input type="radio" name="rate-visibility" value={option.value} checked={visibility === option.value} onChange={() => { setVisibility(option.value); setState("idle"); }} className="mt-0.5 size-4 accent-coral-dark" />
          <span><span className="block font-medium text-warm-gray-900">{option.label}</span><span className="block text-xs text-warm-gray-600">{option.hint}</span></span></label>)}</div>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-[#A51D26] dark:text-[#FF8A8F]">{error}</p>}
      <div className="mt-4 flex items-center gap-3"><button type="submit" disabled={state === "saving"} className={primaryButton}>{state === "saving" ? "Saving…" : "Save rates"}</button>
        {state === "saved" && <p role="status" className="text-sm text-[#0F5C2E] dark:text-[#8FE0B5]">Saved</p>}</div>
    </form>}
  </section>;
}
