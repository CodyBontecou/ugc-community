"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { THEME_EVENT, type ThemePreference } from "@/lib/theme";

// Clicks are handled by THEME_SCRIPT's document listener, so this works the
// same on hydrated Next pages and on the static public pages. THEME_SCRIPT also
// sets aria-pressed before hydration (the public pages never hydrate), so the
// buttons suppress the hydration mismatch; React keeps it in step afterwards.

const CHOICES: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_EVENT, onChange);
  return () => window.removeEventListener(THEME_EVENT, onChange);
}

function current(): ThemePreference {
  const value = document.documentElement.getAttribute("data-theme-pref");
  return value === "light" || value === "dark" ? value : "system";
}

export function ThemeSwitch({ className = "" }: { className?: string }) {
  const preference = useSyncExternalStore<ThemePreference>(subscribe, current, () => "system");
  return (
    <div role="group" aria-label="Color theme" className={`inline-flex gap-1 rounded-full border border-night-line p-1 ${className}`}>
      {CHOICES.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          data-theme-choice={value}
          aria-pressed={preference === value}
          suppressHydrationWarning
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium text-night-fg hover:text-white aria-pressed:bg-white/12 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Icon size={15} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
