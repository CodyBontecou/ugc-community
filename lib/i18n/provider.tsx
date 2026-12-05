"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import en from "@/locales/en.json";
import { DEFAULT_LOCALE, RTL_LOCALES, resolveLocale, translate, type Locale, type Messages } from "./index";

type Translate = (key: keyof typeof en, values?: Record<string, string | number>) => string;
type I18n = { locale: Locale; dir: "ltr" | "rtl"; t: Translate };

const I18nContext = createContext<I18n>({
  locale: DEFAULT_LOCALE,
  dir: "ltr",
  t: (key, values) => translate(en, en, key, values),
});

/** True when a locale file has at least one string that differs from English (it isn't an untouched copy). */
export function hasTranslations(messages: Messages) {
  return Object.entries(messages).some(([key, text]) => text && text !== (en as Messages)[key]);
}

/**
 * Renders English first (so server HTML and hydration match), then switches to the
 * browser's language once it is known and its message file has loaded.
 *
 * Only a few components are translated, so <html lang/dir> stays English: a translated
 * component sets `lang` and `dir` from useI18n() on its own root element. A locale whose
 * file is still an untouched copy of English is not switched to at all.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ locale: Locale; messages: Messages }>({ locale: DEFAULT_LOCALE, messages: en });

  useEffect(() => {
    const locale = resolveLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
    if (locale === DEFAULT_LOCALE) return;
    let cancelled = false;
    import(`@/locales/${locale}.json`)
      .then((module) => {
        const messages = module.default as Messages;
        if (!cancelled && hasTranslations(messages)) setState({ locale, messages });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(
    (): I18n => ({
      locale: state.locale,
      dir: RTL_LOCALES.includes(state.locale) ? "rtl" : "ltr",
      t: ((key, values) => translate(state.messages, en, key, values)) as Translate,
    }),
    [state],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
