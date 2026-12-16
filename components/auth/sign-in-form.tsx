"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Mail, Loader2, CheckCircle } from "lucide-react";
import { signIn } from "@/lib/auth/client";
import { useI18n } from "@/lib/i18n/provider";
import type { SocialProviderId } from "@/lib/auth/providers";
import { SocialSignIn } from "./social-sign-in";

export function SignInForm({
  callbackURL = "/dashboard",
  providers = ["google"],
}: {
  callbackURL?: string;
  providers?: SocialProviderId[];
}) {
  const { t, locale, dir } = useI18n();
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const result = await signIn.magicLink({
        email,
        callbackURL,
      });

      if (result.error) {
        setError(result.error.message || t("auth.signIn.errorSendLink"));
        return;
      }

      setMagicLinkSent(true);
    } catch {
      setError(t("auth.signIn.errorUnexpected"));
    } finally {
      setIsLoading(false);
    }
  };

  if (magicLinkSent) {
    return (
      <div lang={locale} dir={dir} className="w-full min-w-0 max-w-md mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="bg-surface rounded-[var(--radius-xl)] p-5 sm:p-8 shadow-lg border border-warm-gray-100"
        >
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-green-50 flex items-center justify-center">
              <CheckCircle className="w-8 h-8 text-green-500" />
            </div>
            <h1 className="text-2xl font-[family-name:var(--font-display)] text-warm-gray-900 mb-3">
              {t("auth.signIn.sentTitle")}
            </h1>
            <p className="text-warm-gray-600 mb-6 break-words">
              {t("auth.signIn.sentBody", { email })}
            </p>
            <p className="text-sm text-warm-gray-600 mb-6">
              {t("auth.signIn.sentHint")}
            </p>
            <button
              onClick={() => {
                setMagicLinkSent(false);
                setEmail("");
              }}
              className="text-rose-deep hover:text-rose-deep/80 font-medium transition-colors text-sm"
            >
              {t("auth.signIn.useDifferentEmail")}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const anyLoading = isLoading;

  return (
    <div lang={locale} dir={dir} className="w-full min-w-0 max-w-md mx-auto">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="bg-surface rounded-[var(--radius-xl)] p-5 sm:p-8 shadow-lg border border-warm-gray-100"
      >
        <div className="text-center mb-6 sm:mb-8">
          <h1 className="text-3xl sm:text-4xl font-[family-name:var(--font-display)] text-warm-gray-900 mb-2">
            {t("auth.signIn.title")}
          </h1>
          <p className="text-warm-gray-600">
            {t("auth.signIn.subtitle")}
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-[var(--radius-md)] text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-warm-gray-700 mb-1.5"
            >
              {t("auth.signIn.emailLabel")}
            </label>
            <div className="relative">
              <Mail
                size={18}
                className="absolute start-3 top-1/2 -translate-y-1/2 text-warm-gray-600"
              />
              <input
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="send"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-12 w-full min-w-0 text-base ps-10 pe-4 py-3 border border-warm-gray-200 rounded-[var(--radius-md)] text-warm-gray-900 placeholder:text-warm-gray-600 focus:outline-none focus:ring-2 focus:ring-rose/20 focus:border-rose transition-colors"
                placeholder={t("auth.signIn.emailPlaceholder")}
                required
                disabled={anyLoading}
              />
            </div>
          </div>

          <motion.button
            type="submit"
            disabled={anyLoading}
            className="min-h-12 w-full py-3 px-3 sm:px-4 primary-action font-medium rounded-[var(--radius-md)] hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2 text-white"
            whileHover={{ scale: anyLoading ? 1 : 1.01 }}
            whileTap={{ scale: anyLoading ? 1 : 0.99 }}
          >
            {isLoading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                {t("auth.signIn.sending")}
              </>
            ) : (
              t("auth.signIn.submit")
            )}
          </motion.button>
        </form>

        <div className="my-6 flex items-center gap-4">
          <div className="flex-1 h-px bg-warm-gray-200" />
          <span className="text-sm text-warm-gray-600">{t("auth.signIn.divider")}</span>
          <div className="flex-1 h-px bg-warm-gray-200" />
        </div>

        <SocialSignIn
          providers={providers}
          callbackURL={callbackURL}
          disabled={anyLoading}
          onError={setError}
        />


      </motion.div>
    </div>
  );
}
