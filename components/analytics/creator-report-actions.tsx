"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { listProfile } from "@/components/community/list-me-prompt";

export function CopyLink({ url, className, label = "Copy link" }: { url: string; className: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = () => { navigator.clipboard ? navigator.clipboard.writeText(url).then(() => setState("copied"), () => setState("failed")) : setState("failed"); };
  return <>
    <button type="button" data-testid="copy-profile-link" onClick={copy} className={className}>{state === "copied" ? "Copied" : label}</button>
    <span role="status" className={state === "failed" ? "text-sm text-warm-gray-600" : "sr-only"}>{state === "copied" ? "Link copied" : state === "failed" ? `Copy it from here: ${url.replace(/^https?:\/\//, "")}` : ""}</span>
  </>;
}

/** Lists a hidden profile from the analytics page, then reloads it as a listed creator's. */
export function MakeSearchable({ className }: { className: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  async function list() {
    setState("saving");
    try { await listProfile("analytics"); router.refresh(); } catch { setState("failed"); }
  }
  return <>
    <button type="button" data-testid="make-searchable" onClick={list} disabled={state === "saving"} className={className}>{state === "saving" ? "Saving…" : "Make it searchable"}</button>
    {state === "failed" && <p role="alert" className="mt-2 text-sm text-error">We couldn’t list your profile. Please try again.</p>}
  </>;
}
