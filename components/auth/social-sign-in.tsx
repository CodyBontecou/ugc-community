"use client";

import { useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { signIn } from "@/lib/auth/client";
import { useI18n } from "@/lib/i18n/provider";
import type { SocialProviderId } from "@/lib/auth/providers";

const LABELS = {
  google: { key: "auth.signIn.google", name: "Google" },
  apple: { key: "auth.signIn.apple", name: "Apple" },
  tiktok: { key: "auth.signIn.tiktok", name: "TikTok" },
  linkedin: { key: "auth.signIn.linkedin", name: "LinkedIn" },
} as const satisfies Record<SocialProviderId, { key: string; name: string }>;

const ICONS: Record<SocialProviderId, ReactNode> = {
  google: (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" className="shrink-0">
      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" />
      <path fill="#34A853" d="M9.003 18c2.43 0 4.467-.806 5.956-2.18l-2.909-2.26c-.806.54-1.836.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9.002 18z" />
      <path fill="#FBBC05" d="M3.964 10.712A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.33z" />
      <path fill="#EA4335" d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.428 0 9.002 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29c.708-2.127 2.692-3.71 5.036-3.71z" />
    </svg>
  ),
  apple: (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0" fill="currentColor">
      <path d="M16.37 12.73c-.02-2.33 1.9-3.45 1.99-3.5-1.08-1.59-2.77-1.8-3.37-1.83-1.43-.15-2.8.85-3.53.85-.73 0-1.85-.83-3.04-.81-1.56.02-3 .91-3.81 2.31-1.62 2.82-.41 6.99 1.17 9.28.77 1.12 1.69 2.38 2.89 2.33 1.16-.05 1.6-.75 3-.75s1.8.75 3.03.73c1.25-.02 2.04-1.14 2.8-2.27.88-1.3 1.25-2.56 1.27-2.63-.03-.01-2.43-.93-2.45-3.71zM14.06 5.88c.64-.78 1.07-1.85.95-2.93-.92.04-2.04.62-2.7 1.39-.59.69-1.11 1.79-.97 2.85 1.03.08 2.08-.52 2.72-1.31z" />
    </svg>
  ),
  tiktok: (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.3 0 .59.04.86.13V9.4a6.34 6.34 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.86 4.43 6.3 6.3 0 0 0 1.86-4.48V8.73a8.2 8.2 0 0 0 4.77 1.52V6.8a4.85 4.85 0 0 1-.9-.11z" />
    </svg>
  ),
  linkedin: (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path fill="#0A66C2" d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
    </svg>
  ),
};

export function SocialSignIn({
  providers,
  callbackURL,
  disabled,
  onError,
}: {
  providers: SocialProviderId[];
  callbackURL: string;
  disabled?: boolean;
  onError: (message: string | null) => void;
}) {
  const { t } = useI18n();
  const [pending, setPending] = useState<SocialProviderId | null>(null);

  const start = async (provider: SocialProviderId) => {
    onError(null);
    setPending(provider);
    const fail = (message?: string) => {
      onError(message || t("auth.signIn.errorSocial", { provider: LABELS[provider].name }));
      setPending(null);
    };
    try {
      const result = await signIn.social({ provider, callbackURL });
      if (result?.error) fail(result.error.message);
    } catch {
      fail();
    }
  };

  const busy = disabled || pending !== null;
  return (
    <div className="space-y-3">
      {providers.map((provider) => (
        <motion.button
          key={provider}
          type="button"
          data-testid={`sign-in-${provider}`}
          onClick={() => start(provider)}
          disabled={busy}
          className="min-h-12 w-full py-3 px-3 sm:px-4 bg-surface border border-warm-gray-200 text-warm-gray-700 font-medium rounded-[var(--radius-md)] hover:bg-warm-gray-50 hover:border-warm-gray-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-3"
          whileHover={{ scale: busy ? 1 : 1.01 }}
          whileTap={{ scale: busy ? 1 : 0.99 }}
        >
          {pending === provider ? <Loader2 size={18} className="animate-spin" /> : ICONS[provider]}
          {t(LABELS[provider].key)}
        </motion.button>
      ))}
    </div>
  );
}
