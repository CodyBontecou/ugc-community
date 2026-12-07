"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AlertCircle, Check, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { ACCENTS, ACCENT_IDS, BRAND_KIT_EVENT, PROFILE_IMAGE, accentVars, shownBrand, type AccentId, type OwnBrand, type ProfileImageKind } from "@/lib/job-board/profile-brand-shared";
import { CreatorAvatar, CreatorCover } from "./creator-identity";

const card = "rounded-[12px] border border-field-line bg-surface";
const secondary = "inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 disabled:opacity-60";

/**
 * Crops the picked image to the kit's shape from its center and scales it down, in the browser, so uploads are small
 * and every profile gets the same proportions. Re-encoding also drops the photo's metadata (the server strips it too).
 */
async function prepare(file: File, kind: ProfileImageKind): Promise<Blob> {
  const { width, height } = PROFILE_IMAGE[kind];
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("This image couldn’t be read. Try a JPEG or PNG."); });
  const scale = Math.max(width / bitmap.width, height / bitmap.height);
  const crop = { w: width / scale, h: height / scale };
  const canvas = document.createElement("canvas");
  // Never upscale a small image: keep its own size inside the target shape.
  const out = scale > 1 ? { w: Math.round(crop.w), h: Math.round(crop.h) } : { w: width, h: height };
  canvas.width = out.w; canvas.height = out.h;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, out.w, out.h);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, (bitmap.width - crop.w) / 2, (bitmap.height - crop.h) / 2, crop.w, crop.h, 0, 0, out.w, out.h);
  bitmap.close();
  const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.86));
  const blob = (await encode("image/webp").then(result => result?.type === "image/webp" ? result : null)) ?? await encode("image/jpeg");
  if (!blob) throw new Error("This image couldn’t be prepared. Try another one.");
  return blob;
}

/** Profile photo, header image and accent color, under the profile form on /apply-profile. */
export function BrandKitEditor({ initial, name }: { initial: OwnBrand; name: string }) {
  const [brand, setBrand] = useState(initial);
  const [busy, setBusy] = useState<ProfileImageKind | "accent" | null>(null);
  const [notice, setNotice] = useState(""), [error, setError] = useState("");
  const inputs = { photo: useRef<HTMLInputElement>(null), header: useRef<HTMLInputElement>(null) };
  const accentTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(accentTimer.current), []);
  const preview = shownBrand(brand);
  useEffect(() => { window.dispatchEvent(new CustomEvent(BRAND_KIT_EVENT, { detail: shownBrand(brand) })); }, [brand]);

  async function call(kind: ProfileImageKind | "accent", run: () => Promise<Response>, done: string) {
    setBusy(kind); setError(""); setNotice("");
    try {
      const response = await run();
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      // The accent on screen is the creator's latest pick, which may still be waiting to save: a response doesn't undo it.
      setBrand(current => ({ ...result.brand, accent: current.accent })); setNotice(done);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Something went wrong. Please try again."); }
    finally { setBusy(null); }
  }

  async function upload(kind: ProfileImageKind, file: File | undefined) {
    if (!file) return;
    await call(kind, async () => {
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", await prepare(file, kind), kind === "photo" ? "photo" : "header");
      return fetch("/api/job-board/profile/brand", { method: "POST", body });
    }, `${PROFILE_IMAGE[kind].label} saved. It shows on your profile now.`);
    const input = inputs[kind].current;
    if (input) input.value = "";
  }

  async function remove(kind: ProfileImageKind) {
    await call(kind, () => fetch(`/api/job-board/profile/brand?kind=${kind}`, { method: "DELETE" }), `${PROFILE_IMAGE[kind].label} removed.`);
    // The Remove button is gone now: keep keyboard focus on the row, on its Upload button.
    inputs[kind].current?.focus();
  }

  // Arrow keys move through the swatches one at a time: show each choice at once, and save only the one the creator stops on.
  function pick(accent: AccentId | null) {
    setBrand(current => ({ ...current, accent })); setError(""); setNotice("");
    clearTimeout(accentTimer.current);
    accentTimer.current = setTimeout(() => call("accent", () => fetch("/api/job-board/profile/brand", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accent }) }),
      accent ? `Accent set to ${ACCENTS[accent].label.toLowerCase()}.` : "Accent removed."), 600);
  }

  const imageRow = (kind: ProfileImageKind, hint: string) => {
    const has = Boolean(brand[kind]);
    const hidden = kind === "photo" ? brand.photoHidden : brand.headerHidden;
    return <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-3">
        <div><p className="text-sm font-medium text-warm-gray-900">{PROFILE_IMAGE[kind].label}</p><p className="text-[13px] text-warm-gray-600">{hint}</p></div>
        <div className="flex flex-wrap gap-2">
          <label aria-disabled={busy !== null} className={`${secondary} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink aria-disabled:pointer-events-none aria-disabled:opacity-60`}>
            <input ref={inputs[kind]} type="file" accept="image/png,image/jpeg,image/webp,image/heic,image/avif" className="sr-only" onChange={event => upload(kind, event.target.files?.[0])} />
            {busy === kind ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={16} aria-hidden="true" />}{has ? "Replace" : "Upload"}</label>
          {has && <button type="button" disabled={busy !== null} onClick={() => remove(kind)} className={secondary}><Trash2 size={16} aria-hidden="true" />Remove<span className="sr-only"> {PROFILE_IMAGE[kind].label.toLowerCase()}</span></button>}
        </div>
      </div>
      {hidden && <p className="flex items-start gap-1.5 rounded-[8px] bg-[#FFF6F8] px-3 py-2 text-[13px] text-[#B0213F] dark:bg-[#2A1517] dark:text-[#FF8A8F]"><AlertCircle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />We hid this image after a report, so your profile shows the default. Upload a different one to replace it.</p>}
    </div>;
  };

  return <section aria-labelledby="brand-kit-heading" className={`${card} p-5 sm:p-7`}>
    <h2 id="brand-kit-heading" className="text-[22px] font-bold tracking-[-0.02em]">Your look</h2>
    <p className="mb-5 mt-1 text-[15px] text-warm-gray-600">A photo, header and accent color for your profile, directory card and media kit. Each one is optional. Images show right away; anyone can report one that breaks the rules.</p>
    <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div style={accentVars(brand.accent)} aria-label="Preview" role="img" className="overflow-hidden rounded-[12px] border border-field-line bg-warm-white">
        <CreatorCover brand={preview} className="aspect-[3/1] h-auto" />
        <div className="px-5 pb-5">
          <CreatorAvatar name={name || "Your name"} brand={preview} className="relative -mt-9 size-[72px] border-4 border-warm-white text-2xl" />
          <p className={`mt-3 text-sm ${brand.accent ? "font-medium text-[var(--accent)] dark:text-[var(--accent-dark)]" : "text-warm-gray-600"}`}>UGC creator</p>
          <p className="text-2xl font-bold tracking-[-0.03em]">{name || "Your name"}</p>
        </div>
      </div>
      <div className="flex flex-col gap-6">
        {imageRow("photo", "Square, at least 512×512. A clear photo of you works best.")}
        {imageRow("header", "Wide, 1500×500. A still from your work or a flat lay. Cropped from the center.")}
        <fieldset>
          <legend className="text-sm font-medium text-warm-gray-900">Accent color</legend>
          <p className="mb-2.5 text-[13px] text-warm-gray-600">Used for the band under your header and a few details. Every option stays readable in light and dark mode.</p>
          <div className="flex flex-wrap gap-2">
            {ACCENT_IDS.map(id => <label key={id} className="relative inline-flex">
              <input type="radio" name="accent" value={id} checked={brand.accent === id} disabled={busy !== null && busy !== "accent"} onChange={() => pick(id)} className="peer sr-only" />
              <span className="flex size-11 cursor-pointer items-center justify-center rounded-full border-2 border-transparent peer-checked:border-warm-gray-900 peer-focus-visible:ring-2 peer-focus-visible:ring-ink dark:peer-checked:border-[#EDEDED]">
                <span className="flex size-8 items-center justify-center rounded-full bg-[var(--swatch)] dark:bg-[var(--swatch-dark)]" style={{ "--swatch": ACCENTS[id].light, "--swatch-dark": ACCENTS[id].dark } as CSSProperties}>
                  {brand.accent === id && <Check size={16} strokeWidth={3} className="text-white dark:text-[#0A0A0A]" aria-hidden="true" />}</span>
              </span><span className="sr-only">{ACCENTS[id].label}</span></label>)}
            <label className="relative inline-flex">
              <input type="radio" name="accent" value="" checked={brand.accent === null} disabled={busy !== null && busy !== "accent"} onChange={() => pick(null)} className="peer sr-only" />
              <span className="inline-flex h-11 cursor-pointer items-center rounded-full border border-field-line px-4 text-sm font-medium text-warm-gray-800 peer-checked:border-2 peer-checked:border-warm-gray-900 peer-focus-visible:ring-2 peer-focus-visible:ring-ink dark:peer-checked:border-[#EDEDED]">None</span>
            </label>
          </div>
        </fieldset>
        <div aria-live="polite">
          {notice && <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-[#1F5A3D] dark:text-[#8FE0B5]"><Check size={15} aria-hidden="true" />{notice}</p>}
          {error && <p role="alert" className="flex items-center gap-1.5 text-sm font-medium text-[#B0213F] dark:text-[#FF8A8F]"><AlertCircle size={15} aria-hidden="true" />{error}</p>}
        </div>
      </div>
    </div>
  </section>;
}
