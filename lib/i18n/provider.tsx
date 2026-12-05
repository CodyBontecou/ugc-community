"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import en from "@/locales/en.json";
import { DEFAULT_LOCALE, RTL_LOCALES, resolveLocale, translate, type Locale, type Messages } from "./index";

type Translate = (key: keyof typeof en, values?: Record<string, string | number>) => string;

const I18nContext = createContext<{ locale: Locale; t: Translate }>({
  locale: DEFAULT_LOCALE,
  t: (key, values) => translate(en, en, key, values),
});

/**
 * Renders English first (so server HTML and hydration match), then switches to the
 * browser's language once it is known and its message file has loaded.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ locale: Locale; messages: Messages }>({ locale: DEFAULT_LOCALE, messages: en });

  useEffect(() => {
    const locale = resolveLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
    document.documentElement.lang = locale;
    document.documentElement.dir = RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
    if (locale === DEFAULT_LOCALE) return;
    let cancelled = false;
    import(`@/locales/${locale}.json`)
      .then((module) => {
        if (!cancelled) setState({ locale, messages: module.default as Messages });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo(
    () => ({ locale: state.locale, t: ((key, values) => translate(state.messages, en, key, values)) as Translate }),
    [state],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
