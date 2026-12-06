"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { SPACE_LIMITS, SPACE_STARTER, resolveUploads } from "@/lib/job-board/profile-space";
import type { CreatorSpace } from "@/lib/job-board/spaces";
import type { SpaceUpload } from "@/lib/job-board/space-media";
import { VIDEO_PLATFORMS, parseVideoUrl } from "@/lib/job-board/space-video";
import { CustomSpaceFrame } from "./custom-space-frame";

/** Mirrors MEDIA_LIMITS.maxUploads in lib/job-board/space-media.ts, which is server-only. */
const MEDIA_MAX_UPLOADS = 30;
const SITE = (process.env.NEXT_PUBLIC_APP_URL || "https://ugc.community").replace(/\/$/, "");
export const SKILL_PATH = "/skills/ugc-profile-space/SKILL.md";
const INSTALL = `mkdir -p ~/.claude/skills/ugc-profile-space && curl -fsSL ${SITE}${SKILL_PATH} -o ~/.claude/skills/ugc-profile-space/SKILL.md`;

/**
 * The advanced, MySpace-style part of the profile: the creator's own HTML and CSS, shown under their profile card.
 * The preview is the same sandboxed frame brands see, at the card's width.
 */
export function SpaceEditor({ initial, initialUploads, name }: { initial: CreatorSpace | null; initialUploads: SpaceUpload[]; name: string }) {
  const [saved, setSaved] = useState(initial);
  const [uploads, setUploads] = useState(initialUploads);
  const [uploading, setUploading] = useState(""), [videoUrl, setVideoUrl] = useState("");
  const code = useRef<HTMLTextAreaElement>(null);
  const [html, setHtml] = useState(initial?.html ?? SPACE_STARTER.html);
  const [css, setCss] = useState(initial?.css ?? SPACE_STARTER.css);
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [tab, setTab] = useState<"html" | "css">("html");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const size = html.length + css.length;
  const tooBig = size > SPACE_LIMITS.maxCodeChars;
  const dirty = !saved || saved.html !== html || saved.css !== css || saved.enabled !== enabled;

  async function request(method: "PUT" | "DELETE") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/job-board/space", { method, headers: { "Content-Type": "application/json" }, body: method === "PUT" ? JSON.stringify({ html, css, enabled }) : undefined });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save your space");
      if (method === "DELETE") {
        setSaved(null); setUploads([]); setHtml(SPACE_STARTER.html); setCss(SPACE_STARTER.css); setEnabled(true);
        setNotice("Your space and its images were removed from your profile.");
        return;
      }
      const space = result.space as CreatorSpace;
      setSaved(space); setHtml(space.html); setCss(space.css);
      const notes = [
        result.movedStyles ? "<style> tags from your HTML were moved into your CSS." : "",
        result.removed ? "Some code was removed: spaces can’t use scripts, forms, buttons, embeds, or images and fonts from other sites." : "",
        result.missingUploads?.length ? `No uploaded image is called ${result.missingUploads.join(", ")}: upload it, then save again.` : "",
      ].filter(Boolean);
      const status = space.moderation === "hidden" ? "Saved. Your space stays hidden until an admin reviews your changes."
        : space.enabled ? "Saved. Brands see your space under your profile." : "Saved. Your space is switched off.";
      setNotice([status, ...notes].join(" "));
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save your space"); }
    finally { setBusy(false); }
  }
  async function load(event: ChangeEvent<HTMLInputElement>, kind: "html" | "css") {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > SPACE_LIMITS.maxCodeChars * 2) { setError("That file is too large."); return; }
    const text = await file.text();
    if (kind === "html") setHtml(text); else setCss(text);
    setTab(kind); setError(""); setNotice(`Loaded ${file.name}. Check the preview, then save.`);
  }
  /** Puts text into the HTML at the cursor (or at the end), on the HTML tab. */
  function insertHtml(snippet: string) {
    const area = code.current;
    const at = tab === "html" && area ? area.selectionStart : html.length;
    setHtml(current => `${current.slice(0, at)}${at && current[at - 1] !== "\n" ? "\n" : ""}${snippet}\n${current.slice(at)}`);
    setTab("html");
  }
  async function uploadImages(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    setError(""); setNotice("");
    for (const file of files) {
      setUploading(`Uploading ${file.name}…`);
      const form = new FormData();
      form.append("file", file);
      try {
        const response = await fetch("/api/job-board/space/images", { method: "POST", body: form });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || `Could not upload ${file.name}`);
        setUploads(result.uploads);
      } catch (error) { setError(error instanceof Error ? error.message : `Could not upload ${file.name}`); break; }
    }
    setUploading("");
  }
  async function deleteImage(upload: SpaceUpload) {
    setError("");
    try {
      const response = await fetch(`/api/job-board/space/images/${upload.id}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not delete that image");
      setUploads(result.uploads);
      if (html.includes(upload.file)) setNotice(`Deleted ${upload.originalName}. Remove it from your HTML too, or it shows as a broken image.`);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not delete that image"); }
  }
  function addVideo() {
    const link = parseVideoUrl(videoUrl);
    if (!link) { setError("Paste a YouTube, TikTok, Instagram or Vimeo video link."); return; }
    insertHtml(`<ugc-video src="${link.url}"></ugc-video>`);
    setVideoUrl(""); setError("");
    setNotice(`Added a ${VIDEO_PLATFORMS[link.platform]} card. Its thumbnail appears after you save.`);
  }
  async function copyInstall() {
    try { await navigator.clipboard.writeText(INSTALL); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* The command stays visible to copy by hand. */ }
  }

  const fileButton = "inline-flex min-h-11 cursor-pointer items-center rounded-full border-[1.5px] border-field-line px-4 text-sm font-semibold text-warm-gray-800 hover:bg-peach-100 focus-within:ring-4 focus-within:ring-coral/25";
  return <details open={Boolean(initial)} className="group rounded-[12px] border border-peach-200 bg-surface shadow-warm">
    <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-[12px] px-5 py-4 sm:px-8 [&::-webkit-details-marker]:hidden">
      <span><span className="block text-xl font-semibold text-warm-gray-900">Custom HTML &amp; CSS</span><span className="block text-sm text-warm-gray-600">Optional, for technical creators: build your own section under your profile, MySpace style.</span></span>
      <span aria-hidden="true" className="text-2xl text-warm-gray-600 transition-transform group-open:rotate-45">+</span>
    </summary>
    <div className="space-y-6 px-5 pb-6 sm:px-8 sm:pb-8">
      {saved?.moderation === "hidden" && <div role="status" className="rounded-2xl border border-[#F3B8C6] bg-[#FFF6F8] p-4 text-sm text-[#7A1F33]">
        <p className="font-semibold">Your space is hidden from your profile.</p>
        {saved.moderationNote && <p className="mt-1 whitespace-pre-wrap">{saved.moderationNote}</p>}
        <p className="mt-1">{saved.reviewRequested ? "Thanks for your changes. An admin will review them and show your space again if it follows the rules." : "Change it and save to ask for a review. It stays hidden until an admin approves it."}</p>
      </div>}
      <div className="rounded-2xl bg-butter-soft p-4 text-sm text-warm-gray-800">
        <p className="font-semibold text-warm-gray-900">Using a coding agent?</p>
        <p className="mt-1">Give it our skill: it explains what your space can and can’t do, so the agent writes code that works here. For Claude Code, run:</p>
        <div className="mt-3 flex flex-wrap items-stretch gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-xl bg-[#1A1614] px-3 py-2.5 font-mono text-xs text-[#FFE8E3]">{INSTALL}</code>
          <button type="button" onClick={copyInstall} className="min-h-11 rounded-xl bg-[#1A1614] px-4 text-sm font-semibold text-white">{copied ? "Copied" : "Copy"}</button>
        </div>
        <p className="mt-2">Other agents: <a href={SKILL_PATH} target="_blank" rel="noopener" className="font-semibold text-clay underline underline-offset-4">read or download SKILL.md</a> and add it to your agent’s instructions. Then ask for a space and open the files it makes below.</p>
      </div>

      <div className="overflow-hidden rounded-[22px] bg-[#1A1614]">
        <div className="flex flex-wrap items-center gap-1 border-b border-[#453D37] px-3 py-2">
          <div role="tablist" aria-label="Code" className="flex gap-1">
            {(["html", "css"] as const).map(kind => <button key={kind} type="button" role="tab" aria-selected={tab === kind} onClick={() => setTab(kind)} className={`min-h-10 rounded-xl px-4 font-mono text-sm text-white ${tab === kind ? "bg-[#453D37]" : ""}`}>space.{kind}</button>)}
          </div>
          <span className={`ml-auto px-2 font-mono text-xs ${tooBig ? "text-[#FF9A8B]" : "text-[#D4CBC4]"}`}>{(size / 1000).toFixed(1)} KB of {SPACE_LIMITS.maxCodeChars / 1000} KB</span>
        </div>
        <label className="sr-only" htmlFor="space-code">{tab === "html" ? "HTML for your space" : "CSS for your space"}</label>
        <textarea ref={code} id="space-code" spellCheck={false} value={tab === "html" ? html : css} onChange={e => (tab === "html" ? setHtml : setCss)(e.target.value)}
          className="block h-96 w-full resize-y bg-[#1A1614] px-5 py-4 font-mono text-sm leading-relaxed text-[#FFE8E3] focus:outline-none" />
        <p className="border-t border-[#453D37] px-5 py-3 text-xs leading-relaxed text-[#D4CBC4]"><strong className="text-white">HTML and CSS only.</strong> Scripts, forms, buttons and embeds are removed, and nothing loads from other sites: upload your images below and use them by name. Links open in a new tab. Your space grows to fit its content and is as wide as your profile, from phone width up to {SPACE_LIMITS.maxWidth}px.</p>
      </div>

      <div className="space-y-3 rounded-[22px] border border-peach-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-warm-gray-900">Images <span className="font-normal text-warm-gray-600">· {uploads.length} of {MEDIA_MAX_UPLOADS}</span></p>
          <label className={fileButton}>{uploading || "Upload images"}<input type="file" multiple accept="image/png,image/jpeg,image/gif,image/webp" disabled={Boolean(uploading)} className="sr-only" onChange={uploadImages} /></label>
        </div>
        <p className="text-sm text-warm-gray-600">PNG, JPEG, GIF or WebP, up to 5 MB each. Location data is removed from photos. In your code, use the inserted tag, or <code className="rounded bg-warm-gray-100 px-1">upload:file-name.jpg</code> as the image address.</p>
        {uploads.length > 0 && <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">{uploads.map(upload => <li key={upload.id} className="overflow-hidden rounded-2xl border border-peach-200">
          {/* eslint-disable-next-line @next/next/no-img-element -- our own uploaded file, already sized and stripped */}
          <img src={`/space-media/${upload.file}`} alt={upload.originalName} className="aspect-[4/3] w-full bg-warm-gray-100 object-cover" />
          <div className="space-y-1 p-2"><p className="truncate text-xs text-warm-gray-700" title={upload.originalName}>{upload.originalName}</p>
            <div className="flex gap-1"><button type="button" onClick={() => insertHtml(`<img src="/space-media/${upload.file}" alt="">`)} className="min-h-9 flex-1 rounded-lg bg-peach-100 text-xs font-semibold text-clay">Insert</button>
              <button type="button" onClick={() => deleteImage(upload)} aria-label={`Delete ${upload.originalName}`} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-warm-gray-700 hover:bg-peach-100">Delete</button></div></div>
        </li>)}</ul>}
        <div className="flex flex-wrap items-center gap-2 border-t border-peach-200 pt-3">
          <label htmlFor="space-video" className="text-sm font-semibold text-warm-gray-900">Video card</label>
          <input id="space-video" type="url" value={videoUrl} onChange={e => setVideoUrl(e.target.value)} placeholder="Paste a YouTube, TikTok, Instagram or Vimeo link" className="min-h-11 min-w-0 flex-1 rounded-full border-[1.5px] border-field-line bg-surface px-4 text-sm text-warm-gray-900" />
          <button type="button" onClick={addVideo} disabled={!videoUrl.trim()} className="min-h-11 rounded-full bg-[#1A1614] px-4 text-sm font-semibold text-white disabled:opacity-50">Add video card</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className={fileButton}>Open .html file<input type="file" accept=".html,.htm,text/html" className="sr-only" onChange={e => load(e, "html")} /></label>
        <label className={fileButton}>Open .css file<input type="file" accept=".css,text/css" className="sr-only" onChange={e => load(e, "css")} /></label>
        <label className="ml-auto flex min-h-11 items-center gap-3 text-sm text-warm-gray-800"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} className="size-5 accent-coral-dark" />Show on my profile</label>
      </div>

      {error && <p role="alert" className="rounded-2xl bg-[#FFF6F8] px-4 py-3 text-sm font-medium text-[#B0213F]">{error}</p>}
      {notice && <p role="status" className="rounded-2xl bg-[#EFFAF4] px-4 py-3 text-sm font-medium text-[#1F5A3D]">{notice}</p>}

      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={() => request("PUT")} disabled={busy || tooBig || !html.trim() || !dirty} className="primary-action inline-flex min-h-12 items-center rounded-full px-7 font-semibold shadow-[0_10px_26px_rgba(255,107,149,0.3)] dark:shadow-none disabled:opacity-50">{busy ? "Saving…" : saved ? "Save space" : "Add to my profile"}</button>
        {saved && <button type="button" onClick={() => request("DELETE")} disabled={busy} className="inline-flex min-h-12 items-center rounded-full border-[1.5px] border-field-line px-6 font-semibold text-warm-gray-800 disabled:opacity-50">Remove space</button>}
      </div>

      <div className="space-y-3">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-warm-gray-600"><span aria-hidden="true" className="size-2 rounded-full bg-sun" />Live preview · the same sandbox and width brands see</p>
        <div className="rounded-[12px] bg-warm-gray-100 p-3 sm:p-4"><div className="mx-auto max-w-[1136px]"><CustomSpaceFrame title={`Preview of ${name || "your"} space`} html={resolveUploads(html, uploads)} css={resolveUploads(css, uploads)} videos={saved?.videos} /></div></div>
      </div>
    </div>
  </details>;
}
