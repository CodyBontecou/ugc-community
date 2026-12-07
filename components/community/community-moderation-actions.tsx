"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CommunitySubject } from "@/lib/job-board/community-reports-shared";

const ACTIONS: Record<CommunitySubject, { action: string; label: string; danger: boolean }[]> = {
  portfolio_item: [{ action: "hide", label: "Hide video", danger: true }, { action: "keep", label: "Keep", danger: false }],
  testimonial: [{ action: "revoke", label: "Revoke confirmation", danger: true }, { action: "remove_text", label: "Remove text only", danger: true }, { action: "keep", label: "Keep", danger: false }],
  collab_request: [{ action: "cancel", label: "Cancel request", danger: true }, { action: "keep", label: "Keep", danger: false }],
  profile_images: [{ action: "hide_photo", label: "Hide photo", danger: true }, { action: "hide_header", label: "Hide header", danger: true }, { action: "hide_both", label: "Hide both", danger: true }, { action: "keep", label: "Keep", danger: false }],
};

/** An admin's decision on a reported video, testimonial, confirmation request or profile image. Every action but Keep emails the creator. */
export function CommunityModerationActions({ subjectType, subjectId }: { subjectType: CommunitySubject; subjectId: string }) {
  const router = useRouter();
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function decide(action: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/community", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subjectType, subjectId, action, note }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save that decision");
      router.refresh();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save that decision"); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <label className="block text-xs font-medium text-warm-gray-700">Note to the creator (optional, sent with the email)
      <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={2} className="mt-1 block w-full rounded-[8px] border border-field-line bg-surface px-2.5 py-1.5 text-sm font-normal" /></label>
    <div className="flex flex-wrap gap-2">{ACTIONS[subjectType].map(option => <button key={option.action} type="button" disabled={busy} onClick={() => decide(option.action)}
      className={`min-h-10 rounded-[8px] px-3.5 text-sm font-semibold disabled:opacity-50 ${option.danger ? "border border-[#B0213F] text-[#B0213F] dark:border-[#FF8A8F] dark:text-[#FF8A8F]" : "border border-field-line text-warm-gray-900"}`}>{option.label}</button>)}</div>
    {error && <p role="alert" className="text-sm font-medium text-[#B0213F] dark:text-[#FF8A8F]">{error}</p>}
  </div>;
}
