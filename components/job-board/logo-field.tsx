"use client";
import { useEffect, useRef, useState } from "react";
import { ImageUp } from "lucide-react";
import { CompanyLogo } from "./company-logo";

/**
 * The /post-job form's optional logo. The image uploads straight away and the form keeps only its file name
 * (a hidden "companyLogo" field), so drafts and the submission stay small JSON.
 * With no logo chosen, it looks up the one this account used last time for the same company.
 */
export function LogoField({ value, onChange, company }: { value: string; onChange: (file: string) => void; company: string }) {
  const [status, setStatus] = useState<"idle" | "uploading">("idle"), [message, setMessage] = useState(""), [error, setError] = useState("");
  // Once the brand removes or replaces a logo, stop filling one in for them.
  const chosen = useRef(Boolean(value));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (value) chosen.current = true; }, [value]);

  useEffect(() => {
    const name = company.trim();
    if (chosen.current || !name) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/job-board/company-logo?company=${encodeURIComponent(name)}`, { signal: controller.signal });
        const result = await response.json().catch(() => ({})) as { file?: string | null };
        if (response.ok && result.file && !chosen.current) { onChange(result.file); setMessage(`Using the logo from your last ${name} listing.`); }
      } catch { /* No suggestion. */ }
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [company]); // eslint-disable-line react-hooks/exhaustive-deps

  async function upload(file: File) {
    chosen.current = true;
    setError(""); setMessage("");
    if (file.size > 1024 * 1024) { setError("Logos can be up to 1 MB. Export a smaller PNG or JPEG."); return; }
    setStatus("uploading");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/job-board/company-logo", { method: "POST", body });
      const result = await response.json().catch(() => ({})) as { file?: string; error?: string };
      if (!response.ok || !result.file) { setError(result.error || "Couldn't upload that logo. Please try again."); return; }
      onChange(result.file);
    } catch { setError("Couldn't upload that logo. Check your connection and try again."); }
    finally { setStatus("idle"); if (input.current) input.current.value = ""; }
  }

  const button = "inline-flex h-10 cursor-pointer items-center gap-2 rounded-[8px] border border-field-line bg-surface px-3.5 text-sm font-medium text-warm-gray-900 hover:bg-peach-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rose-deep";
  return <fieldset aria-describedby="company-logo-hint">
    <legend className="mb-2 block text-sm font-medium text-warm-gray-900">Logo <span className="font-normal text-warm-gray-600">(optional)</span></legend>
    <input type="hidden" name="companyLogo" value={value} />
    <div className="flex flex-wrap items-center gap-3">
      <CompanyLogo company={company || "Brand"} file={value} size={48} />
      <label className={`${button} ${status === "uploading" ? "pointer-events-none opacity-60" : ""}`}>
        <ImageUp size={16} aria-hidden="true" />{status === "uploading" ? "Uploading…" : value ? "Replace logo" : "Upload logo"}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={status === "uploading"}
          onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      </label>
      {value && <button type="button" onClick={() => { chosen.current = true; onChange(""); setMessage(""); }} className="inline-flex h-10 items-center px-2 text-sm text-warm-gray-600 underline-offset-4 hover:text-warm-gray-900 hover:underline">Remove</button>}
    </div>
    <p id="company-logo-hint" role={error ? "alert" : "status"} className={`mt-1.5 text-[13px] ${error ? "text-[#C4262F] dark:text-[#FF8A8F]" : "text-warm-gray-600"}`}>
      {error || message || "A square PNG, JPEG or WebP, up to 1 MB. It shows next to your brand name on the job page and in the feed."}
    </p>
  </fieldset>;
}
