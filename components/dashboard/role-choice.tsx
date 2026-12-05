"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Megaphone, Sparkles } from "lucide-react";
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

const OPTIONS: { role: DashboardRole; icon: typeof Sparkles; title: string; body: string; points: string[] }[] = [
  { role: "creator", icon: Sparkles, title: "I’m a creator", body: "I make UGC and want paid briefs.", points: ["Build a profile brands can see", "Apply to jobs in one click", "Track your applications"] },
  { role: "brand", icon: Megaphone, title: "I’m hiring creators", body: "I post jobs for a brand or agency.", points: ["Post jobs for free", "See who views and applies", "Feature a listing to reach more creators"] },
];

/** First-visit onboarding on /dashboard: pick the creator or job-poster dashboard. */
export function RoleChooser({ firstName }: { firstName: string }) {
  const { choose, busy, saving, error } = useRoleSaver();
  return (
    <div className="mx-auto max-w-4xl space-y-6 sm:space-y-8" data-testid="dashboard-role-chooser">
      <div className="text-center">
        <p className="mb-2 text-xs font-medium uppercase tracking-[0.16em] text-warm-gray-500">Welcome to ugc.community</p>
        <h1 className="break-words text-3xl sm:text-4xl">Hey {firstName}! What brings you here?</h1>
        <p className="mx-auto mt-2 max-w-xl text-warm-gray-600">We’ll set up your dashboard around it. You can switch any time.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {OPTIONS.map(option => (
          <button key={option.role} type="button" disabled={busy} onClick={() => choose(option.role)} data-testid={`choose-role-${option.role}`}
            className="group flex flex-col rounded-[28px] border border-warm-gray-200 bg-surface p-6 text-left transition-colors hover:border-rose hover:bg-peach-100/40 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 sm:p-8">
            <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-peach-100 text-rose"><option.icon size={24} aria-hidden="true" /></span>
            <span className="text-2xl font-[family-name:var(--font-display)] text-warm-gray-900">{option.title}</span>
            <span className="mt-1 text-sm text-warm-gray-600">{option.body}</span>
            <ul className="mt-4 space-y-2 text-sm text-warm-gray-700">{option.points.map(point => <li key={point} className="flex gap-2"><span aria-hidden="true" className="text-rose">•</span>{point}</li>)}</ul>
            <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-rose">{saving === option.role ? "Setting up…" : "Continue"}<ArrowRight size={16} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" /></span>
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-center text-sm text-red-600">{error}</p>}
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
        className="inline-flex min-h-11 items-center text-sm text-rose underline underline-offset-4 disabled:opacity-60">
        {busy ? "Switching…" : other === "brand" ? "Hiring creators? Switch to the job poster dashboard" : "Are you a creator? Switch to the creator dashboard"}
      </button>
      {error && <span role="alert" className="block text-xs text-red-600">{error}</span>}
    </span>
  );
}
