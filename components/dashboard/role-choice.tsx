"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import type { DashboardRole } from "@/lib/job-board/dashboard-role";

async function saveRole(role: DashboardRole) {
  const response = await fetch("/api/account/role", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ role }) });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "Could not save that. Please try again.");
}

function useRoleSaver() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState<DashboardRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const choose = async (role: DashboardRole) => {
    setSaving(role); setError(null);
    try {
      await saveRole(role);
      startTransition(() => router.refresh());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that. Please try again.");
    } finally { setSaving(null); }
  };
  return { choose, busy: pending || saving !== null, saving, error };
}

const OPTIONS: { role: DashboardRole; title: string; body: string; points: string[]; cta: string }[] = [
  { role: "creator", title: "I’m a creator", body: "I make UGC and want paid briefs.", points: ["Build a profile brands can see", "Apply to jobs in one click", "Track every application"], cta: "Continue as a creator" },
  { role: "brand", title: "I’m hiring creators", body: "I post jobs for a brand or agency.", points: ["Post jobs for free", "See who views and applies", "Feature a listing to reach more creators"], cta: "Continue as a job poster" },
];

// Small, decorative previews of what each dashboard holds.
function CreatorArt({ initial }: { initial: string }) {
  return <div className="w-full max-w-[260px] rounded-[10px] border border-field-line bg-surface p-3.5 shadow-[0_12px_30px_-18px_rgba(122,52,18,0.4)]">
    <div className="mb-3 flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-full sunset-fill text-[13px] font-semibold text-[#1A1614]">{initial}</span>
      <span><span className="block text-[13px] font-semibold text-warm-gray-900">Your profile</span><span className="block text-xs text-warm-gray-500">Niches · Work links</span></span>
    </div>
    <div className="grid grid-cols-3 gap-1.5"><span className="h-11 rounded-[6px] bg-[#FFE7A3]" /><span className="h-11 rounded-[6px] bg-[#FFD0B8]" /><span className="h-11 rounded-[6px] bg-[#FFC2D2]" /></div>
  </div>;
}
function PosterArt() {
  return <div className="w-full max-w-[260px] rounded-[10px] border border-field-line bg-surface p-3.5 shadow-[0_12px_30px_-18px_rgba(122,52,18,0.4)]">
    <span className="mb-0.5 block text-[13px] font-semibold text-warm-gray-900">Your listing</span>
    <span className="mb-3 block text-xs text-warm-gray-500">Your brand</span>
    <div className="flex items-end justify-between">
      <span className="flex h-[34px] items-end gap-1">{[12, 18, 15, 26, 34].map((height, index) => <span key={index} style={{ height }} className={`w-2.5 rounded-[2px] ${["bg-[#FFD0B8]", "bg-[#FFB59E]", "bg-[#FF9A8B]", "bg-[#FF7F96]", "bg-[#FF6B95]"][index]}`} />)}</span>
      <span className="inline-flex h-6 items-center rounded-full bg-[#E9F8EE] px-2 text-xs font-medium text-[#0F6B33]">Live</span>
    </div>
  </div>;
}

/** First-visit onboarding on /dashboard: pick the creator or job-poster dashboard. */
export function RoleChooser({ firstName }: { firstName: string }) {
  const { choose, busy, saving, error } = useRoleSaver();
  return (
    <div className="mx-auto max-w-[1000px] pb-12 pt-6 sm:pt-12" data-testid="dashboard-role-chooser">
      <h1 className="mb-3 text-center text-[clamp(2rem,5vw,2.75rem)] leading-[1.05] tracking-[-0.04em]">Hey {firstName}, what brings you here?</h1>
      <p className="mx-auto mb-10 max-w-[520px] text-center text-base text-warm-gray-600">We’ll set up your dashboard around it. You can switch any time.</p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,400px),1fr))] gap-5">
        {OPTIONS.map(option => (
          <button key={option.role} type="button" disabled={busy} onClick={() => choose(option.role)} data-testid={`choose-role-${option.role}`}
            className="group flex flex-col overflow-hidden rounded-[12px] border border-field-line bg-surface text-left transition-[border-color,box-shadow] hover:border-[#FF9A8B] hover:shadow-[0_1px_2px_rgba(122,52,18,0.06),0_24px_48px_-20px_rgba(255,122,104,0.35)] dark:hover:shadow-md disabled:opacity-60">
            <span aria-hidden="true" className={`flex h-[180px] items-center justify-center border-b border-field-line px-6 ${option.role === "creator" ? "bg-[linear-gradient(130deg,#FFE7A3_0%,#FFCEC4_55%,#FFB8CC_100%)] dark:bg-none dark:bg-peach-200" : "bg-warm-white"}`}>
              {option.role === "creator" ? <CreatorArt initial={firstName === "there" ? "Y" : firstName.charAt(0).toUpperCase()} /> : <PosterArt />}
            </span>
            <span className="flex flex-1 flex-col px-[26px] pb-[26px] pt-6">
              <span className="text-[22px] font-semibold tracking-[-0.02em] text-warm-gray-900">{option.title}</span>
              <span className="mt-1 text-[15px] text-warm-gray-600">{option.body}</span>
              <span className="my-5 flex flex-col gap-2.5 text-sm text-warm-gray-900">{option.points.map(point => <span key={point} className="flex items-center gap-2.5"><Check size={15} strokeWidth={2.5} aria-hidden="true" className="shrink-0 text-[#0F6B33]" />{point}</span>)}</span>
              <span className={`mt-auto inline-flex h-11 items-center justify-center gap-2 rounded-[8px] text-[15px] font-semibold ${option.role === "creator" ? "primary-action" : "bg-ink text-on-ink group-hover:bg-ink-hover"}`}>{saving === option.role ? "Setting up…" : option.cta}<ArrowRight size={16} aria-hidden="true" /></span>
            </span>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="mt-5 text-center text-sm text-[#C4262F]">{error}</p>}
      <p className="mt-7 text-center text-[13px] text-warm-gray-500">Do both? Pick the one you’ll use most. The other is one click away on your dashboard.</p>
    </div>
  );
}

/** Small "switch to the other dashboard" control, used on both dashboards and in settings. */
export function RoleSwitch({ current, className = "" }: { current: DashboardRole; className?: string }) {
  const { choose, busy, error } = useRoleSaver();
  const other: DashboardRole = current === "creator" ? "brand" : "creator";
  return (
    <span className={className}>
      <button type="button" disabled={busy} onClick={() => choose(other)} data-testid="switch-dashboard-role"
        className="inline-flex min-h-11 items-center text-sm text-warm-gray-900 underline underline-offset-4 disabled:opacity-60">
        {busy ? "Switching…" : other === "brand" ? "Hiring creators? Switch to the job poster dashboard" : "Are you a creator? Switch to the creator dashboard"}
      </button>
      {error && <span role="alert" className="block text-xs text-[#C4262F]">{error}</span>}
    </span>
  );
}
